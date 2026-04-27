import type { SubstrateSpace, ToulminComponentEdge, ToulminEdgeType } from "@/lib/types";
import { TOULMIN_COLORS } from "@/lib/colors";
import { RELATION_STYLES } from "@/features/workspace/edges";
import { isCorpusRelation } from "@/lib/grammar";
import {
  themeNodeId,
  type ManualEdge,
  type SemanticGroup,
  type WorkspaceNode,
} from "@/stores/workspace-store";
import { IDENTITY, type Transform } from "./zoom";
import type { PhantomNode } from "./phantoms";
import type { StanceRelation, StanceSide } from "./stance-edges";
import type { ProjectedNode } from "./types";

const PAD_TOP = { top: 28, right: 12, bottom: 12, left: 12 } as const;
const PAD_BOTTOM = { top: 12, right: 12, bottom: 28, left: 12 } as const;

type Pad = { top: number; right: number; bottom: number; left: number };

const PANEL_GRID: Record<string, { col: number; row: number; pad: Pad }> = {
  claims: { col: 0, row: 0, pad: PAD_TOP },
  evidence: { col: 1, row: 0, pad: PAD_TOP },
  warrants: { col: 0, row: 1, pad: PAD_BOTTOM },
  qualifiers: { col: 1, row: 1, pad: PAD_BOTTOM },
};

const VIEW_MARGIN = 2;

export type CrossEdgeFamily = "structure" | "relation";

export interface CrossSpaceEdge {
  id: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  sourceType: string;
  targetType: string;
  family: CrossEdgeFamily;
  relation: ToulminEdgeType;
}

interface GlobalPoint {
  x: number;
  y: number;
  visible: boolean;
}

function toGlobal(
  panelId: string,
  point: { x: number; y: number },
  panelW: number,
  panelH: number,
  transform: Transform,
): GlobalPoint | null {
  const entry = PANEL_GRID[panelId];
  if (!entry) return null;
  const { col, row, pad } = entry;
  const plotW = panelW - pad.left - pad.right;
  const plotH = panelH - pad.top - pad.bottom;
  const lx = (pad.left + point.x * plotW) * transform.k + transform.x;
  const ly = (pad.top + point.y * plotH) * transform.k + transform.y;
  const visible =
    lx >= pad.left - VIEW_MARGIN &&
    lx <= panelW - pad.right + VIEW_MARGIN &&
    ly >= pad.top - VIEW_MARGIN &&
    ly <= panelH - pad.bottom + VIEW_MARGIN;
  return { x: col * panelW + lx, y: row * panelH + ly, visible };
}

export interface EdgeVisibility {
  selectionNodeIds: Set<string>;
  litNodeIds: Set<string>;
  focusNodeId: string | null;
}

function edgeVisible(edge: ToulminComponentEdge, v: EdgeVisibility): boolean {
  const bothSelected =
    v.selectionNodeIds.has(edge.source_id) && v.selectionNodeIds.has(edge.target_id);
  const bothLit = v.litNodeIds.has(edge.source_id) && v.litNodeIds.has(edge.target_id);
  if (v.focusNodeId === null) return bothLit;
  const incident = edge.source_id === v.focusNodeId || edge.target_id === v.focusNodeId;
  return bothSelected || (incident && bothLit);
}

export function computeProjectedEdges(
  edges: ToulminComponentEdge[],
  panelNodes: Map<string, ProjectedNode[]>,
  visibility: EdgeVisibility,
  containerW: number,
  containerH: number,
  panelTransforms: Record<string, Transform> = {},
): CrossSpaceEdge[] {
  if (!visibility.litNodeIds.size || !containerW || !containerH) return [];

  const panelW = containerW / 2;
  const panelH = containerH / 2;

  const nodeMap = new Map<string, { panelId: string; node: ProjectedNode }>();
  for (const [panelId, nodes] of panelNodes) {
    for (const node of nodes) nodeMap.set(node.id, { panelId, node });
  }

  const result: CrossSpaceEdge[] = [];

  for (const edge of edges) {
    if (!edgeVisible(edge, visibility)) continue;
    const s = nodeMap.get(edge.source_id);
    const t = nodeMap.get(edge.target_id);
    if (!s || !t) continue;

    const sp = toGlobal(s.panelId, s.node, panelW, panelH, panelTransforms[s.panelId] ?? IDENTITY);
    const tp = toGlobal(t.panelId, t.node, panelW, panelH, panelTransforms[t.panelId] ?? IDENTITY);
    if (!sp?.visible || !tp?.visible) continue;

    result.push({
      id: `${edge.source_id}:${edge.target_id}:${edge.edge_type}`,
      sx: sp.x,
      sy: sp.y,
      tx: tp.x,
      ty: tp.y,
      sourceType: s.node.componentType,
      targetType: t.node.componentType,
      family: isCorpusRelation(edge.edge_type) ? "relation" : "structure",
      relation: edge.edge_type,
    });
  }

  return result;
}

export interface ManualCrossEdge {
  id: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  color: string;
  relation: ToulminEdgeType;
}

export function computeThemeAnchors(
  groups: SemanticGroup[],
  panelNodes: Map<string, ProjectedNode[]>,
): Map<string, SubstratePoint> {
  const anchors = new Map<string, SubstratePoint>();
  for (const group of groups) {
    const inPanel = panelNodes.get(group.space);
    if (!inPanel?.length) continue;
    const members = new Set(group.componentIds);
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const node of inPanel) {
      if (!members.has(node.id)) continue;
      sx += node.x;
      sy += node.y;
      n += 1;
    }
    if (n === 0) continue;
    anchors.set(themeNodeId(group.id), { panelId: group.space, x: sx / n, y: sy / n });
  }
  return anchors;
}

interface SubstratePoint {
  panelId: string;
  x: number;
  y: number;
}

export interface StanceCrossEdge {
  id: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  stance: StanceSide;
  color: string;
  width: number;
}

const STANCE_COLOR: Record<StanceSide, string> = {
  support: TOULMIN_COLORS.backing,
  attack: TOULMIN_COLORS.rebuttal,
};

export function computeStanceCrossEdges(
  relations: StanceRelation[],
  phantomsBySpace: Map<SubstrateSpace, PhantomNode[]>,
  panelNodes: Map<string, ProjectedNode[]>,
  containerW: number,
  containerH: number,
  panelTransforms: Record<string, Transform> = {},
): StanceCrossEdge[] {
  if (!relations.length || !containerW || !containerH) return [];

  const panelW = containerW / 2;
  const panelH = containerH / 2;

  const phantomPoints = new Map<string, SubstratePoint>();
  for (const [space, list] of phantomsBySpace) {
    for (const phantom of list)
      phantomPoints.set(phantom.id, { panelId: space, x: phantom.x, y: phantom.y });
  }

  const componentPoints = new Map<string, SubstratePoint>();
  for (const [panelId, list] of panelNodes) {
    for (const node of list) componentPoints.set(node.id, { panelId, x: node.x, y: node.y });
  }

  const result: StanceCrossEdge[] = [];
  for (const relation of relations) {
    const anchor = phantomPoints.get(relation.authoredNodeId);
    const component = componentPoints.get(relation.componentId);
    if (!anchor || !component) continue;
    const [from, to] = relation.towardAuthored ? [component, anchor] : [anchor, component];
    const sp = toGlobal(
      from.panelId,
      from,
      panelW,
      panelH,
      panelTransforms[from.panelId] ?? IDENTITY,
    );
    const tp = toGlobal(to.panelId, to, panelW, panelH, panelTransforms[to.panelId] ?? IDENTITY);
    if (!sp?.visible || !tp?.visible) continue;
    result.push({
      id: `stance:${relation.authoredNodeId}:${relation.componentId}`,
      sx: sp.x,
      sy: sp.y,
      tx: tp.x,
      ty: tp.y,
      stance: relation.stance,
      color: STANCE_COLOR[relation.stance],
      width: 1.8,
    });
  }
  return result;
}

export function computeManualCrossEdges(
  manualEdges: ManualEdge[],
  nodes: WorkspaceNode[],
  panelNodes: Map<string, ProjectedNode[]>,
  phantomsBySpace: Map<SubstrateSpace, PhantomNode[]>,
  containerW: number,
  containerH: number,
  panelTransforms: Record<string, Transform> = {},
  groups: SemanticGroup[] = [],
): ManualCrossEdge[] {
  if (!manualEdges.length || !containerW || !containerH) return [];

  const panelW = containerW / 2;
  const panelH = containerH / 2;

  const projectedByComponentId = new Map<string, SubstratePoint>();
  for (const [panelId, list] of panelNodes) {
    for (const node of list) projectedByComponentId.set(node.id, { panelId, x: node.x, y: node.y });
  }

  const phantomByNodeId = new Map<string, SubstratePoint>();
  for (const [space, list] of phantomsBySpace) {
    for (const phantom of list)
      phantomByNodeId.set(phantom.id, { panelId: space, x: phantom.x, y: phantom.y });
  }

  const themeAnchors = computeThemeAnchors(groups, panelNodes);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  function resolve(workspaceNodeId: string): SubstratePoint | null {
    const theme = themeAnchors.get(workspaceNodeId);
    if (theme) return theme;
    const phantom = phantomByNodeId.get(workspaceNodeId);
    if (phantom) return phantom;
    const node = nodeById.get(workspaceNodeId);
    if (!node) return null;
    return projectedByComponentId.get(node.componentId) ?? null;
  }

  const result: ManualCrossEdge[] = [];
  for (const manual of manualEdges) {
    const s = resolve(manual.source);
    const t = resolve(manual.target);
    if (!s || !t) continue;
    const sp = toGlobal(s.panelId, s, panelW, panelH, panelTransforms[s.panelId] ?? IDENTITY);
    const tp = toGlobal(t.panelId, t, panelW, panelH, panelTransforms[t.panelId] ?? IDENTITY);
    if (!sp?.visible || !tp?.visible) continue;
    result.push({
      id: `manual:${manual.id}`,
      sx: sp.x,
      sy: sp.y,
      tx: tp.x,
      ty: tp.y,
      color: RELATION_STYLES[manual.relation].color,
      relation: manual.relation,
    });
  }

  return result;
}
