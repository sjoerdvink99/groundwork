import { TOULMIN_COLORS } from "@/lib/colors";
import { MARK_INK, TOULMIN_SHAPES, traceMark } from "@/lib/shapes";
import type { ToulminComponentType } from "@/lib/types";
import type { LensStance } from "@/stores/lens-store";
import type { ColorScale } from "./attributes";
import { facetKeyOf, type PanelFilter } from "./composition";
import type { PlotRect } from "./labels";
import type { PhantomNode } from "./phantoms";
import type { ProjectedNode } from "./types";

export const LENS_COLORS: Record<LensStance, string> = {
  support: TOULMIN_COLORS.backing,
  attack: TOULMIN_COLORS.rebuttal,
  mixed: TOULMIN_COLORS.warrant,
};

const PHANTOM_KINDS: Record<PhantomNode["kind"], ToulminComponentType> = {
  claim: "claim",
  evidence: "grounds",
  backing: "backing",
  warrant: "warrant",
  qualifier: "qualifier",
  rebuttal: "rebuttal",
};

const NODE_R = 4.5;
const NODE_R_LIT = 6.5;
const NODE_R_DIM = 3.5;

interface NodeStyle {
  r: number;
  opacity: number;
  stroke: string;
  strokeWidth: number;
  emphasis: boolean;
  fill?: string;
}

export interface PanelScene {
  space: string;
  nodes: ProjectedNode[];
  phantoms: PhantomNode[];
  plot: PlotRect;
  toSx: (nx: number) => number;
  toSy: (ny: number) => number;
  colorScale: ColorScale | null;
  filter: PanelFilter | null;
  colorFilter: string | null;
  lensStances: Record<string, LensStance> | null;
  litNodeIds: Set<string>;
  agentHighlightedIds: Set<string>;
  citationHoverComponentId: string | null;
  hoverArgumentId: string | null;
  hoverLitNodeIds: Set<string> | null;
  hoveredDocumentId: string | null;
  hoveredComponentId: string | null;
  hoveredNodeId: string | null;
  hoveredPhantomId: string | null;
  hoveredWorkspaceNodeId: string | null;
  groundedPhantomIds: Set<string>;
  hasHighlight: boolean;
}

function nodeStyle(n: ProjectedNode, scene: PanelScene): NodeStyle {
  if (scene.filter && facetKeyOf(scene.space, n) !== scene.filter.key) {
    return { r: NODE_R_DIM, opacity: 0.06, stroke: "none", strokeWidth: 0, emphasis: false };
  }
  if (scene.colorFilter && scene.colorScale && scene.colorScale.keyOf(n) !== scene.colorFilter) {
    return { r: NODE_R_DIM, opacity: 0.06, stroke: "none", strokeWidth: 0, emphasis: false };
  }
  const isCited = scene.citationHoverComponentId === n.id;
  const isCompHover = scene.hoveredComponentId !== null && n.id === scene.hoveredComponentId;
  const isHov = scene.hoveredNodeId === n.id;
  const isLit =
    scene.litNodeIds.has(n.id) ||
    scene.agentHighlightedIds.has(n.argumentId) ||
    (scene.hoverLitNodeIds
      ? scene.hoverLitNodeIds.has(n.id)
      : scene.hoverArgumentId !== null && n.argumentId === scene.hoverArgumentId);
  const isDocHover = scene.hoveredDocumentId !== null && n.documentId === scene.hoveredDocumentId;

  if (isCited || isCompHover) {
    return {
      r: NODE_R_LIT + 2,
      opacity: 1,
      stroke: "rgba(15,23,42,0.85)",
      strokeWidth: 2,
      emphasis: true,
    };
  }

  if (scene.lensStances) {
    const stance = scene.lensStances[n.argumentId];
    if (stance) {
      const active = isHov || isLit;
      return {
        r: active ? NODE_R_LIT + 1 : NODE_R_LIT,
        opacity: 0.95,
        stroke: active ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.15)",
        strokeWidth: active ? 1.5 : 1,
        emphasis: true,
        fill: LENS_COLORS[stance],
      };
    }
    if (isHov || isLit) {
      return {
        r: NODE_R_LIT,
        opacity: 0.6,
        stroke: "rgba(0,0,0,0.22)",
        strokeWidth: 1.5,
        emphasis: true,
      };
    }
    return { r: NODE_R_DIM, opacity: 0.1, stroke: "none", strokeWidth: 0, emphasis: false };
  }

  if (isHov || isLit) {
    return {
      r: NODE_R_LIT,
      opacity: 0.95,
      stroke: "rgba(0,0,0,0.22)",
      strokeWidth: 1.5,
      emphasis: true,
    };
  }
  if (isDocHover) {
    return {
      r: NODE_R + 0.5,
      opacity: 0.85,
      stroke: "rgba(0,0,0,0.1)",
      strokeWidth: 1,
      emphasis: true,
    };
  }
  if (scene.hasHighlight) {
    return { r: NODE_R_DIM, opacity: 0.18, stroke: "none", strokeWidth: 0, emphasis: false };
  }
  return { r: NODE_R, opacity: 0.7, stroke: "none", strokeWidth: 0, emphasis: false };
}

export function drawPanel(ctx: CanvasRenderingContext2D, scene: PanelScene): void {
  const { nodes, phantoms, plot, toSx, toSy, colorScale } = scene;
  const { hoveredPhantomId, hoveredWorkspaceNodeId, groundedPhantomIds } = scene;
  const styles = getComputedStyle(ctx.canvas);
  const cardColor = styles.getPropertyValue("--color-card").trim();
  const borderColor = styles.getPropertyValue("--color-border").trim();
  const plotW = plot.right - plot.left;
  const plotH = plot.bottom - plot.top;

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(plot.left + 0.5, plot.top + 0.5, plotW - 1, plotH - 1);
  ctx.stroke();

  const drawNode = (n: ProjectedNode, s: NodeStyle) => {
    const cx = toSx(n.x);
    const cy = toSy(n.y);
    const color = s.fill ?? colorScale?.colorOf(n) ?? MARK_INK;
    ctx.globalAlpha = s.opacity;
    ctx.fillStyle = color;
    ctx.lineJoin = "round";
    traceMark(ctx, TOULMIN_SHAPES[n.componentType], cx, cy, s.r);
    ctx.fill();
    if (s.stroke !== "none") {
      ctx.globalAlpha = 1;
      ctx.lineWidth = s.strokeWidth;
      ctx.strokeStyle = s.stroke;
      ctx.stroke();
    }
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.left, plot.top, plotW, plotH);
  ctx.clip();

  const emphasized: { n: ProjectedNode; s: NodeStyle }[] = [];
  for (const n of nodes) {
    const s = nodeStyle(n, scene);
    if (s.emphasis) emphasized.push({ n, s });
    else drawNode(n, s);
  }
  for (const { n, s } of emphasized) drawNode(n, s);

  if (phantoms.length > 0) {
    const nodeById = new Map(nodes.map((n) => [n.id, n]));

    for (const phantom of phantoms) {
      const cx = toSx(phantom.x);
      const cy = toSy(phantom.y);
      const kind = PHANTOM_KINDS[phantom.kind];
      const color = MARK_INK;
      const active = hoveredPhantomId === phantom.id || hoveredWorkspaceNodeId === phantom.id;

      if (active && !groundedPhantomIds.has(phantom.id)) {
        ctx.setLineDash([1, 3]);
        for (const neighbor of phantom.neighbors) {
          const target = nodeById.get(neighbor.component_id);
          if (!target) continue;
          const tx = toSx(target.x);
          const ty = toSy(target.y);
          ctx.globalAlpha = 0.12 + 0.38 * Math.max(0, Math.min(1, neighbor.similarity));
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.arc(tx, ty, NODE_R_LIT + 2, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      const size = active ? 6 : 5;
      ctx.globalAlpha = active ? 0.9 : 0.55;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 1.55 + 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.globalAlpha = 1;
      ctx.lineJoin = "round";
      ctx.fillStyle = cardColor;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      traceMark(ctx, TOULMIN_SHAPES[kind], cx, cy, size);
      ctx.fill();
      ctx.stroke();

      ctx.font = "600 9px ui-sans-serif, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3;
      ctx.strokeStyle = cardColor;
      const labelX = cx + size * 1.6 + 6;
      const labelY = cy - size * 1.6 - 2;
      ctx.strokeText(phantom.label, labelX, labelY);
      ctx.fillStyle = color;
      ctx.fillText(phantom.label, labelX, labelY);
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}
