import { MarkerType, type Edge } from "@xyflow/react";
import { TOULMIN_COLORS } from "@/lib/colors";
import type {
  EvidencePiece,
  OperationResultPayload,
  ToulminComponentEdge,
  ToulminEdgeType,
} from "@/lib/types";
import type { ManualEdge, WorkspaceNode, WorkspaceResult } from "@/stores/workspace-store";
import { pieceKey } from "./piece-key";

export type WorkspaceEdgeKind = "structural" | "stance" | "provenance" | "authored";

export interface WorkspaceEdgeData extends Record<string, unknown> {
  kind: WorkspaceEdgeKind;
  label: string;
  legendLabel: string;
  color: string;
  width: number;
  dashed: boolean;
  baseOpacity: number;
  sourceArgumentId: string | null;
  targetArgumentId: string | null;
  manualEdgeId?: string;
}

export type WorkspaceFlowEdge = Edge<WorkspaceEdgeData, "workspaceEdge">;

interface RelationStyle {
  label: string;
  color: string;
  dashed: boolean;
  opacity: number;
}

export const RELATION_STYLES: Record<ToulminEdgeType, RelationStyle> = {
  GROUNDS_FOR: {
    label: "grounds for",
    color: TOULMIN_COLORS.grounds,
    dashed: false,
    opacity: 0.85,
  },
  WARRANTS: { label: "warrants", color: TOULMIN_COLORS.warrant, dashed: false, opacity: 0.85 },
  DRAWS_ON: { label: "draws on", color: TOULMIN_COLORS.warrant, dashed: true, opacity: 0.6 },
  MEMBER_OF: { label: "member of", color: TOULMIN_COLORS.qualifier, dashed: true, opacity: 0.5 },
  BACKS: { label: "backs", color: TOULMIN_COLORS.backing, dashed: false, opacity: 0.85 },
  QUALIFIES: { label: "qualifies", color: TOULMIN_COLORS.qualifier, dashed: true, opacity: 0.6 },
  REBUTS: { label: "rebuts", color: TOULMIN_COLORS.rebuttal, dashed: false, opacity: 0.85 },
  UNDERMINES: { label: "undermines", color: TOULMIN_COLORS.rebuttal, dashed: true, opacity: 0.75 },
  CORROBORATES: {
    label: "corroborates",
    color: TOULMIN_COLORS.backing,
    dashed: true,
    opacity: 0.6,
  },
  REPLICATES: { label: "replicates", color: TOULMIN_COLORS.backing, dashed: true, opacity: 0.5 },
  REFINES: { label: "refines", color: TOULMIN_COLORS.claim, dashed: true, opacity: 0.6 },
  CONTENDS: { label: "contends", color: TOULMIN_COLORS.rebuttal, dashed: true, opacity: 0.75 },
  SIMILAR: { label: "similar", color: TOULMIN_COLORS.qualifier, dashed: true, opacity: 0.3 },
};

const STANCE_STYLES = {
  support: { label: "supports", color: TOULMIN_COLORS.backing },
  attack: { label: "opposes", color: TOULMIN_COLORS.rebuttal },
} as const;

const IMPACT_LABELS = { support: "strengthens", attack: "weakens" } as const;

function edge(
  id: string,
  source: string,
  target: string,
  data: WorkspaceEdgeData,
  animated = false,
): WorkspaceFlowEdge {
  return {
    id,
    source,
    target,
    type: "workspaceEdge",
    animated,
    data,
    markerEnd: { type: MarkerType.ArrowClosed, color: data.color, width: 14, height: 14 },
  };
}

function structuralEdges(
  graphEdges: ToulminComponentEdge[],
  nodes: WorkspaceNode[],
): WorkspaceFlowEdge[] {
  const nodeByComponent = new Map(nodes.map((n) => [n.componentId, n]));
  const edges: WorkspaceFlowEdge[] = [];
  const seen = new Set<string>();
  for (const e of graphEdges) {
    const source = nodeByComponent.get(e.source_id);
    const target = nodeByComponent.get(e.target_id);
    if (!source || !target) continue;
    const id = `rel-${source.id}-${target.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const style = RELATION_STYLES[e.edge_type];
    edges.push(
      edge(id, source.id, target.id, {
        kind: "structural",
        label: style.label,
        legendLabel: style.label,
        color: style.color,
        width: 1.5,
        dashed: style.dashed,
        baseOpacity: style.opacity,
        sourceArgumentId: source.argumentId,
        targetArgumentId: target.argumentId,
      }),
    );
  }
  return edges;
}

interface StanceLink {
  resultIndex: number;
  piece: EvidencePiece;
  authoredNodeId: string;
  towardAuthored: boolean;
  labels: Record<"support" | "attack", string>;
}

function stanceLinks(payload: OperationResultPayload, resultIndex: number): StanceLink[] {
  const links: StanceLink[] = [];
  const supportAttack = {
    support: STANCE_STYLES.support.label,
    attack: STANCE_STYLES.attack.label,
  };
  if (payload.type === "evidence") {
    for (const piece of [...payload.supporting, ...payload.opposing]) {
      links.push({
        resultIndex,
        piece,
        authoredNodeId: payload.hypothesis.id,
        towardAuthored: true,
        labels: supportAttack,
      });
    }
  } else if (payload.type === "weigh") {
    for (const hypothesis of payload.hypotheses) {
      for (const piece of [...hypothesis.supporting, ...hypothesis.opposing]) {
        links.push({
          resultIndex,
          piece,
          authoredNodeId: hypothesis.id,
          towardAuthored: true,
          labels: supportAttack,
        });
      }
    }
  } else if (payload.type === "impact") {
    for (const piece of [...payload.strengthens, ...payload.weakens]) {
      links.push({
        resultIndex,
        piece,
        authoredNodeId: payload.note.id,
        towardAuthored: false,
        labels: IMPACT_LABELS,
      });
    }
  }
  return links;
}

function stanceEdges(nodes: WorkspaceNode[], results: WorkspaceResult[]): WorkspaceFlowEdge[] {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const nodesByComponent = new Map<string, WorkspaceNode[]>();
  const nodesByArgument = new Map<string, WorkspaceNode[]>();
  for (const n of nodes) {
    const byComponent = nodesByComponent.get(n.componentId) ?? [];
    byComponent.push(n);
    nodesByComponent.set(n.componentId, byComponent);
    const byArgument = nodesByArgument.get(n.argumentId) ?? [];
    byArgument.push(n);
    nodesByArgument.set(n.argumentId, byArgument);
  }

  const links: StanceLink[] = [];
  results.forEach((r, index) => {
    if (r.payload) links.push(...stanceLinks(r.payload, index));
  });

  const byPair = new Map<string, StanceLink>();
  for (const link of links) {
    if (link.piece.stance === "neutral") continue;
    const key = `${link.authoredNodeId}-${pieceKey(link.piece)}`;
    const existing = byPair.get(key);
    if (!existing || link.resultIndex >= existing.resultIndex) byPair.set(key, link);
  }

  const edges: WorkspaceFlowEdge[] = [];
  for (const link of byPair.values()) {
    const authored = nodeById.get(link.authoredNodeId);
    const corpusNodes = link.piece.component_id
      ? nodesByComponent.get(link.piece.component_id)
      : nodesByArgument.get(link.piece.argument_id);
    if (!authored || !corpusNodes?.length) continue;
    const stance = link.piece.stance as "support" | "attack";
    const style = STANCE_STYLES[stance];
    const width = 1.75;
    const label = link.labels[stance];
    for (const corpusNode of corpusNodes) {
      const [source, target] = link.towardAuthored
        ? [corpusNode, authored]
        : [authored, corpusNode];
      edges.push(
        edge(`stance-${source.id}-${target.id}`, source.id, target.id, {
          kind: "stance",
          label,
          legendLabel: link.labels[stance],
          color: style.color,
          width,
          dashed: true,
          baseOpacity: 0.9,
          sourceArgumentId: source.argumentId,
          targetArgumentId: target.argumentId,
        }),
      );
    }
  }
  return edges;
}

function provenanceEdges(
  nodes: WorkspaceNode[],
  results: WorkspaceResult[],
  themeNodeIds: string[],
): WorkspaceFlowEdge[] {
  const nodeIds = new Set<string>([...nodes.map((n) => n.id), ...themeNodeIds]);
  const edges: WorkspaceFlowEdge[] = [];
  for (const result of results) {
    for (const pillId of result.sourcePillIds ?? []) {
      if (!nodeIds.has(pillId)) continue;
      edges.push(
        edge(
          `op-${pillId}-${result.id}`,
          pillId,
          result.id,
          {
            kind: "provenance",
            label: `input to ${result.label}`,
            legendLabel: "operation input",
            color: "var(--color-muted-foreground)",
            width: 1.25,
            dashed: true,
            baseOpacity: 0.45,
            sourceArgumentId: null,
            targetArgumentId: null,
          },
          result.status === "running",
        ),
      );
    }
  }
  return edges;
}

interface EdgeEndpoint {
  id: string;
  argumentId: string | null;
}

function authoredEdges(
  manualEdges: ManualEdge[],
  nodes: WorkspaceNode[],
  themeNodeIds: string[],
): WorkspaceFlowEdge[] {
  const endpoints = new Map<string, EdgeEndpoint>(
    nodes.map((n) => [n.id, { id: n.id, argumentId: n.argumentId }]),
  );
  for (const id of themeNodeIds) endpoints.set(id, { id, argumentId: null });

  const edges: WorkspaceFlowEdge[] = [];
  for (const manual of manualEdges) {
    const source = endpoints.get(manual.source);
    const target = endpoints.get(manual.target);
    if (!source || !target) continue;
    const style = RELATION_STYLES[manual.relation];
    edges.push(
      edge(`manual-${manual.id}`, source.id, target.id, {
        kind: "authored",
        label: style.label,
        legendLabel: "authored link",
        color: style.color,
        width: 2,
        dashed: false,
        baseOpacity: 0.95,
        sourceArgumentId: source.argumentId,
        targetArgumentId: target.argumentId,
        manualEdgeId: manual.id,
      }),
    );
  }
  return edges;
}

export function remapCollapsedEdges(
  edges: WorkspaceFlowEdge[],
  remap: Map<string, string>,
): WorkspaceFlowEdge[] {
  if (remap.size === 0) return edges;
  const kept: WorkspaceFlowEdge[] = [];
  const grouped = new Map<string, WorkspaceFlowEdge[]>();
  for (const e of edges) {
    if (!e.data) continue;
    const source = remap.get(e.source) ?? e.source;
    const target = remap.get(e.target) ?? e.target;
    if (source === target) continue;
    if (source === e.source && target === e.target) {
      kept.push(e);
      continue;
    }
    const key = `${e.data.kind}|${source}|${target}`;
    const list = grouped.get(key);
    const moved = { ...e, source, target };
    if (list) list.push(moved);
    else grouped.set(key, [moved]);
  }
  for (const [key, list] of grouped) {
    const base = list[0];
    const data = base.data!;
    if (list.length === 1) {
      kept.push(base);
      continue;
    }
    const uniform = list.every((e) => e.data!.label === data.label);
    const width = Math.min(
      4,
      Math.max(...list.map((e) => e.data!.width)) + 0.4 * (list.length - 1),
    );
    kept.push(
      edge(
        `agg-${key}`,
        base.source,
        base.target,
        uniform
          ? { ...data, width, manualEdgeId: undefined }
          : {
              kind: data.kind,
              label: `${list.length} relations`,
              legendLabel: "bundled relations",
              color: "var(--color-muted-foreground)",
              width,
              dashed: false,
              baseOpacity: 0.7,
              sourceArgumentId: data.sourceArgumentId,
              targetArgumentId: data.targetArgumentId,
            },
        list.some((e) => e.animated),
      ),
    );
  }
  return kept;
}

export function buildWorkspaceEdges(
  graphEdges: ToulminComponentEdge[],
  nodes: WorkspaceNode[],
  results: WorkspaceResult[],
  manualEdges: ManualEdge[] = [],
  themeNodeIds: string[] = [],
): WorkspaceFlowEdge[] {
  return [
    ...structuralEdges(graphEdges, nodes),
    ...stanceEdges(nodes, results),
    ...authoredEdges(manualEdges, nodes, themeNodeIds),
    ...provenanceEdges(nodes, results, themeNodeIds),
  ];
}

export interface EdgeLegendEntry {
  label: string;
  color: string;
  dashed: boolean;
  kind: WorkspaceEdgeKind;
}

export function edgeLegendEntries(edges: WorkspaceFlowEdge[]): EdgeLegendEntry[] {
  const entries = new Map<string, EdgeLegendEntry>();
  for (const e of edges) {
    if (!e.data || entries.has(e.data.legendLabel)) continue;
    entries.set(e.data.legendLabel, {
      label: e.data.legendLabel,
      color: e.data.color,
      dashed: e.data.dashed,
      kind: e.data.kind,
    });
  }
  const order: WorkspaceEdgeKind[] = ["authored", "stance", "structural", "provenance"];
  return [...entries.values()].sort(
    (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.label.localeCompare(b.label),
  );
}
