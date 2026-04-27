import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { TOULMIN_COLORS } from "@/lib/colors";
import { PANEL_TITLE_CLASS } from "@/lib/constants";
import { useElementSize } from "@/lib/hooks/use-element-size";
import { KindMark } from "@/components/KindMark";
import { MARK_INK, markPath, markRadius, TOULMIN_SHAPES, traceMark } from "@/lib/shapes";
import type { Document, ToulminComponentType } from "@/lib/types";
import type { LensStance } from "@/stores/lens-store";
import { useUIStore } from "@/stores/ui-store";
import { NodeTooltip } from "./NodeTooltip";
import { PhantomTooltip } from "./PhantomTooltip";
import { RegionGistTooltip, type GistRegion } from "./RegionGistTooltip";
import { PanelCompositionPill } from "./PanelCompositionPill";
import { computeComposition, facetKeyOf, type PanelFilter } from "./composition";
import type { AxisScale, ColorScale } from "./attributes";
import type { PhantomNode } from "./phantoms";
import type { ClusterCentroid } from "./clusters";
import type { PanelGroupView } from "./groups";
import { hullRegion, hullTop, regionArea, regionContains, regionPath } from "./hull";
import { buildLabelLayout, type PlotRect } from "./labels";
import type { PanelConfig, ProjectedNode } from "./types";
import {
  clampTransform,
  IDENTITY,
  panBy,
  zoomAtPoint,
  type Transform,
  type ZoomBounds,
} from "./zoom";

interface TooltipState {
  node: ProjectedNode;
  clientX: number;
  clientY: number;
}

interface PhantomTooltipState {
  phantom: PhantomNode;
  clientX: number;
  clientY: number;
}

interface GistTooltipState {
  region: GistRegion;
  clientX: number;
  clientY: number;
}

const LENS_COLORS: Record<LensStance, string> = {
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

interface BrushRect {
  nx0: number;
  ny0: number;
  nx1: number;
  ny1: number;
}

type Gesture = "idle" | "drawing" | "moving" | "panning";

interface Props {
  config: PanelConfig;
  nodes: ProjectedNode[];
  xScale: AxisScale | null;
  yScale: AxisScale | null;
  colorScale: ColorScale | null;
  nodeLabels: Map<string, string>;
  documentMap: Map<string, Document>;
  centroids: ClusterCentroid[];
  litNodeIds: Set<string>;
  agentHighlightedIds: Set<string>;
  citationHoverComponentId: string | null;
  hoverArgumentId: string | null;
  hoverLitNodeIds: Set<string> | null;
  hoveredDocumentId: string | null;
  hoveredComponentId: string | null;
  phantoms: PhantomNode[];
  groundedPhantomIds: Set<string>;
  lensStances: Record<string, LensStance> | null;
  hoveredWorkspaceNodeId: string | null;
  suppressTooltip: boolean;
  resetKey?: number;
  groups: PanelGroupView[];
  onGroupSelect: (group: PanelGroupView) => void;
  onGroupRename: (id: string, label: string) => void;
  onGroupRemove: (id: string) => void;
  onGroupContextMenu: (group: PanelGroupView, clientX: number, clientY: number) => void;
  renameRequestId: string | null;
  onRenameRequestHandled: () => void;
  onNodeClick: (node: ProjectedNode) => void;
  onHoverNode: (node: ProjectedNode | null) => void;
  onPhantomHover: (id: string | null) => void;
  onPhantomClick: (phantom: PhantomNode) => void;
  onTransformChange?: (transform: Transform) => void;
  onBrushEnd: (nodes: ProjectedNode[]) => void;
  onBrushMove: (nodes: ProjectedNode[]) => void;
  onBrushContextMenu?: (nodes: ProjectedNode[], clientX: number, clientY: number) => void;
  onNodeContextMenu?: (node: ProjectedNode, clientX: number, clientY: number) => void;
}

const PAD_TOP = { top: 28, right: 12, bottom: 12, left: 12 } as const;
const PAD_BOTTOM = { top: 12, right: 12, bottom: 28, left: 12 } as const;
const NODE_R = 4.5;
const NODE_R_LIT = 6.5;
const NODE_R_DIM = 3.5;
const DRAG_THRESHOLD = 5;
const HULL_PAD = 16;
const GROUP_HUE = "var(--color-primary)";
const HULL_LABEL_FONT = 9.5;
const HULL_LABEL_CHAR_WIDTH = 0.55;
const HULL_LABEL_COUNT_WIDTH = 14;
const HULL_LABEL_HIT_HEIGHT = 15;
const HULL_LABEL_DISSOLVE_GAP = 18;
const GIST_DWELL_MS = 1400;
const GIST_MOVE_TOLERANCE = 8;
const GIST_MIN_MEMBERS = 2;

interface NodeStyle {
  r: number;
  opacity: number;
  stroke: string;
  strokeWidth: number;
  emphasis: boolean;
  fill?: string;
}

export function ProjectionPanel({
  config,
  nodes,
  xScale,
  yScale,
  colorScale,
  nodeLabels,
  documentMap,
  centroids,
  litNodeIds,
  agentHighlightedIds,
  citationHoverComponentId,
  hoverArgumentId,
  hoverLitNodeIds,
  hoveredDocumentId,
  hoveredComponentId,
  phantoms,
  lensStances,
  hoveredWorkspaceNodeId,
  groundedPhantomIds,
  suppressTooltip,
  resetKey,
  groups,
  onGroupSelect,
  onGroupRename,
  onGroupRemove,
  onGroupContextMenu,
  renameRequestId,
  onRenameRequestHandled,
  onNodeClick,
  onHoverNode,
  onPhantomHover,
  onPhantomClick,
  onTransformChange,
  onBrushEnd,
  onBrushMove,
  onBrushContextMenu,
  onNodeContextMenu,
}: Props) {
  const { ref: sizeRef, width, height } = useElementSize<HTMLDivElement>();
  const containerElRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useCallback(
    (el: HTMLDivElement | null) => {
      containerElRef.current = el;
      sizeRef(el);
    },
    [sizeRef],
  );
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const PAD = config.labelPosition === "bottom" ? PAD_BOTTOM : PAD_TOP;

  const gestureRef = useRef<Gesture>("idle");
  const drawOriginRef = useRef<{ x: number; y: number } | null>(null);
  const moveOriginRef = useRef<{ mouseX: number; mouseY: number; brush: BrushRect } | null>(null);
  const panOriginRef = useRef<{ mouseX: number; mouseY: number; transform: Transform } | null>(
    null,
  );
  const wasDragRef = useRef(false);
  const brushRef = useRef<BrushRect | null>(null);

  const [brush, setBrushState] = useState<BrushRect | null>(null);
  const [transform, setTransform] = useState<Transform>(IDENTITY);
  const [hovered, setHovered] = useState<ProjectedNode | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [hoveredPhantom, setHoveredPhantom] = useState<PhantomNode | null>(null);
  const [phantomTooltip, setPhantomTooltip] = useState<PhantomTooltipState | null>(null);
  const [cursorMove, setCursorMove] = useState(false);
  const [hoveredGroupId, setHoveredGroupId] = useState<string | null>(null);
  const [gistTooltip, setGistTooltip] = useState<GistTooltipState | null>(null);
  const [renamingGroup, setRenamingGroup] = useState<{
    id: string;
    label: string;
    sx: number;
    sy: number;
  } | null>(null);
  const [filter, setFilter] = useState<PanelFilter | null>(null);
  const [colorFilter, setColorFilter] = useState<string | null>(null);

  const showNodeTooltip = useUIStore((s) => s.showNodeTooltip);
  const showThemeGist = useUIStore((s) => s.showThemeGist);
  const gistTimerRef = useRef<number | null>(null);
  const gistDwellRef = useRef<{ key: string; clientX: number; clientY: number } | null>(null);

  const nodeTooltipVisible =
    tooltip !== null &&
    showNodeTooltip &&
    !suppressTooltip &&
    phantomTooltip === null &&
    gistTooltip === null;

  const cancelGistDwell = useCallback(() => {
    if (gistTimerRef.current !== null) {
      window.clearTimeout(gistTimerRef.current);
      gistTimerRef.current = null;
    }
    gistDwellRef.current = null;
    setGistTooltip(null);
  }, []);

  useEffect(() => cancelGistDwell, [cancelGistDwell]);

  function trackGistDwell(region: GistRegion | null, clientX: number, clientY: number) {
    if (!showThemeGist || region === null) {
      cancelGistDwell();
      return;
    }
    const armed = gistDwellRef.current;
    if (
      armed &&
      armed.key === region.key &&
      Math.hypot(clientX - armed.clientX, clientY - armed.clientY) <= GIST_MOVE_TOLERANCE
    ) {
      return;
    }
    cancelGistDwell();
    gistDwellRef.current = { key: region.key, clientX, clientY };
    gistTimerRef.current = window.setTimeout(() => {
      gistTimerRef.current = null;
      if (gestureRef.current === "idle") setGistTooltip({ region, clientX, clientY });
    }, GIST_DWELL_MS);
  }

  useEffect(() => {
    if (colorFilter && (!colorScale || !colorScale.legend.some((l) => l.key === colorFilter))) {
      setColorFilter(null);
    }
  }, [colorScale, colorFilter]);

  const composition = useMemo(() => computeComposition(config.id, nodes), [config.id, nodes]);

  useEffect(() => {
    if (filter && !composition.rows.some((r) => r.key === filter.key)) setFilter(null);
  }, [filter, composition]);

  useEffect(() => {
    if (lensStances) setFilter(null);
  }, [lensStances]);

  const filteredCount = useMemo(() => {
    if (!filter) return nodes.length;
    return nodes.reduce((acc, n) => acc + (facetKeyOf(config.id, n) === filter.key ? 1 : 0), 0);
  }, [filter, nodes, config.id]);

  useEffect(() => {
    gestureRef.current = "idle";
    drawOriginRef.current = null;
    moveOriginRef.current = null;
    wasDragRef.current = false;
    brushRef.current = null;
    setBrushState(null);
    setHovered(null);
    setTooltip(null);
    setHoveredPhantom(null);
    setPhantomTooltip(null);
    setCursorMove(false);
    setHoveredGroupId(null);
    cancelGistDwell();
    setRenamingGroup(null);
    setFilter(null);
    setColorFilter(null);
  }, [resetKey, cancelGistDwell]);

  function setBrush(b: BrushRect | null) {
    brushRef.current = b;
    setBrushState(b);
  }

  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = Math.max(1, height - PAD.top - PAD.bottom);

  const bounds: ZoomBounds = {
    minK: 1,
    maxK: 8,
    left: PAD.left,
    right: PAD.left + plotW,
    top: PAD.top,
    bottom: PAD.top + plotH,
  };

  const boundsRef = useRef<ZoomBounds>(bounds);
  boundsRef.current = bounds;

  const onTransformChangeRef = useRef(onTransformChange);
  onTransformChangeRef.current = onTransformChange;

  useEffect(() => {
    onTransformChangeRef.current?.(transform);
  }, [transform]);

  const toSx = (nx: number) => (PAD.left + nx * plotW) * transform.k + transform.x;
  const toSy = (ny: number) => (PAD.top + ny * plotH) * transform.k + transform.y;
  const toNx = (sx: number) => ((sx - transform.x) / transform.k - PAD.left) / plotW;
  const toNy = (sy: number) => ((sy - transform.y) / transform.k - PAD.top) / plotH;

  useEffect(() => {
    setTransform((t) =>
      clampTransform(t, {
        minK: 1,
        maxK: 8,
        left: PAD.left,
        right: PAD.left + plotW,
        top: PAD.top,
        bottom: PAD.top + plotH,
      }),
    );
  }, [plotW, plotH, PAD.left, PAD.top]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: globalThis.WheelEvent) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0015);
      setTransform((t) =>
        zoomAtPoint(t, factor, e.clientX - r.left, e.clientY - r.top, boundsRef.current),
      );
      setHovered(null);
      setTooltip(null);
      setHoveredGroupId(null);
      cancelGistDwell();
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [width, height, cancelGistDwell]);

  const hasHighlight =
    litNodeIds.size > 0 ||
    agentHighlightedIds.size > 0 ||
    hoveredDocumentId !== null ||
    hoveredComponentId !== null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "rgba(0,0,0,0.015)";
    ctx.strokeStyle = "rgba(0,0,0,0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(PAD.left + 0.5, PAD.top + 0.5, plotW - 1, plotH - 1);
    ctx.fill();
    ctx.stroke();

    const styleFor = (n: ProjectedNode): NodeStyle => {
      if (filter && facetKeyOf(config.id, n) !== filter.key) {
        return { r: NODE_R_DIM, opacity: 0.06, stroke: "none", strokeWidth: 0, emphasis: false };
      }
      if (colorFilter && colorScale && colorScale.keyOf(n) !== colorFilter) {
        return { r: NODE_R_DIM, opacity: 0.06, stroke: "none", strokeWidth: 0, emphasis: false };
      }
      const isCited = citationHoverComponentId === n.id;
      const isCompHover = hoveredComponentId !== null && n.id === hoveredComponentId;
      const isHov = hovered?.id === n.id;
      const isLit =
        litNodeIds.has(n.id) ||
        agentHighlightedIds.has(n.argumentId) ||
        (hoverLitNodeIds
          ? hoverLitNodeIds.has(n.id)
          : hoverArgumentId !== null && n.argumentId === hoverArgumentId);
      const isDocHover = hoveredDocumentId !== null && n.documentId === hoveredDocumentId;

      if (isCited || isCompHover) {
        return {
          r: NODE_R_LIT + 2,
          opacity: 1,
          stroke: "rgba(15,23,42,0.85)",
          strokeWidth: 2,
          emphasis: true,
        };
      }

      if (lensStances) {
        const stance = lensStances[n.argumentId];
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
      if (hasHighlight) {
        return { r: NODE_R_DIM, opacity: 0.18, stroke: "none", strokeWidth: 0, emphasis: false };
      }
      return { r: NODE_R, opacity: 0.7, stroke: "none", strokeWidth: 0, emphasis: false };
    };

    const px = (nx: number) => (PAD.left + nx * plotW) * transform.k + transform.x;
    const py = (ny: number) => (PAD.top + ny * plotH) * transform.k + transform.y;

    const drawNode = (n: ProjectedNode, s: NodeStyle) => {
      const cx = px(n.x);
      const cy = py(n.y);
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
    ctx.rect(PAD.left, PAD.top, plotW, plotH);
    ctx.clip();

    const emphasized: { n: ProjectedNode; s: NodeStyle }[] = [];
    for (const n of nodes) {
      const s = styleFor(n);
      if (s.emphasis) emphasized.push({ n, s });
      else drawNode(n, s);
    }
    for (const { n, s } of emphasized) drawNode(n, s);

    if (phantoms.length > 0) {
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      const cardColor =
        getComputedStyle(canvas).getPropertyValue("--color-card").trim() || "#ffffff";

      for (const phantom of phantoms) {
        const cx = px(phantom.x);
        const cy = py(phantom.y);
        const kind = PHANTOM_KINDS[phantom.kind];
        const color = MARK_INK;
        const active = hoveredPhantom?.id === phantom.id || hoveredWorkspaceNodeId === phantom.id;

        if (active && !groundedPhantomIds.has(phantom.id)) {
          ctx.setLineDash([1, 3]);
          for (const neighbor of phantom.neighbors) {
            const target = nodeById.get(neighbor.component_id);
            if (!target) continue;
            const tx = px(target.x);
            const ty = py(target.y);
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
  }, [
    nodes,
    width,
    height,
    plotW,
    plotH,
    PAD.left,
    PAD.top,
    transform,
    litNodeIds,
    agentHighlightedIds,
    citationHoverComponentId,
    hoverArgumentId,
    hoverLitNodeIds,
    hoveredDocumentId,
    hoveredComponentId,
    hovered,
    hasHighlight,
    lensStances,
    phantoms,
    hoveredPhantom,
    hoveredWorkspaceNodeId,
    groundedPhantomIds,
    filter,
    colorScale,
    colorFilter,
    config.id,
  ]);

  function svgPoint(e: MouseEvent<SVGSVGElement>): { x: number; y: number } {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function brushContains(b: BrushRect, pt: { x: number; y: number }): boolean {
    return pt.x >= toSx(b.nx0) && pt.x <= toSx(b.nx1) && pt.y >= toSy(b.ny0) && pt.y <= toSy(b.ny1);
  }

  function inPlotScreen(sx: number, sy: number): boolean {
    return (
      sx >= PAD.left - 2 &&
      sx <= PAD.left + plotW + 2 &&
      sy >= PAD.top - 2 &&
      sy <= PAD.top + plotH + 2
    );
  }

  function findNearest(pt: { x: number; y: number }): ProjectedNode | null {
    let best: ProjectedNode | null = null;
    let bestDist = 14;
    for (const n of nodes) {
      const sx = toSx(n.x);
      const sy = toSy(n.y);
      if (!inPlotScreen(sx, sy)) continue;
      const d = Math.hypot(sx - pt.x, sy - pt.y);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    }
    return best;
  }

  function findNearestPhantom(pt: { x: number; y: number }): PhantomNode | null {
    let best: PhantomNode | null = null;
    let bestDist = 14;
    for (const p of phantoms) {
      const sx = toSx(p.x);
      const sy = toSy(p.y);
      if (!inPlotScreen(sx, sy)) continue;
      const d = Math.hypot(sx - pt.x, sy - pt.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function nodesInBrush(b: BrushRect): ProjectedNode[] {
    return nodes.filter((n) => n.x >= b.nx0 && n.x <= b.nx1 && n.y >= b.ny0 && n.y <= b.ny1);
  }

  function clampedMove(origin: BrushRect, dsx: number, dsy: number): BrushRect {
    const dnx = dsx / (plotW * transform.k);
    const dny = dsy / (plotH * transform.k);
    const w = origin.nx1 - origin.nx0;
    const h = origin.ny1 - origin.ny0;
    const nx0 = Math.max(0, Math.min(1 - w, origin.nx0 + dnx));
    const ny0 = Math.max(0, Math.min(1 - h, origin.ny0 + dny));
    return { nx0, ny0, nx1: nx0 + w, ny1: ny0 + h };
  }

  function handleDoubleClick() {
    setTransform(IDENTITY);
  }

  function handleMouseDown(e: MouseEvent<SVGSVGElement>) {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      const pt = svgPoint(e);
      wasDragRef.current = false;
      gestureRef.current = "panning";
      panOriginRef.current = { mouseX: pt.x, mouseY: pt.y, transform };
      return;
    }
    if (e.button !== 0) return;
    const pt = svgPoint(e);
    wasDragRef.current = false;

    const current = brushRef.current;
    if (current && brushContains(current, pt)) {
      gestureRef.current = "moving";
      moveOriginRef.current = { mouseX: pt.x, mouseY: pt.y, brush: { ...current } };
    } else {
      if (current) {
        setBrush(null);
        onBrushEnd([]);
      }
      gestureRef.current = "drawing";
      drawOriginRef.current = pt;
    }
  }

  function handleMouseMove(e: MouseEvent<SVGSVGElement>) {
    const pt = svgPoint(e);
    const gesture = gestureRef.current;

    if (gesture === "panning" && panOriginRef.current) {
      wasDragRef.current = true;
      const o = panOriginRef.current;
      setTransform(panBy(o.transform, pt.x - o.mouseX, pt.y - o.mouseY, bounds));
      setHovered(null);
      setTooltip(null);
      setHoveredGroupId(null);
      cancelGistDwell();
      return;
    }

    if (gesture === "drawing" && drawOriginRef.current) {
      const s = drawOriginRef.current;
      if (
        !wasDragRef.current &&
        (Math.abs(pt.x - s.x) > DRAG_THRESHOLD || Math.abs(pt.y - s.y) > DRAG_THRESHOLD)
      ) {
        wasDragRef.current = true;
      }
      if (wasDragRef.current) {
        setBrush({
          nx0: toNx(Math.min(s.x, pt.x)),
          ny0: toNy(Math.min(s.y, pt.y)),
          nx1: toNx(Math.max(s.x, pt.x)),
          ny1: toNy(Math.max(s.y, pt.y)),
        });
      }
    } else if (gesture === "moving" && moveOriginRef.current) {
      wasDragRef.current = true;
      const o = moveOriginRef.current;
      const newBrush = clampedMove(o.brush, pt.x - o.mouseX, pt.y - o.mouseY);
      setBrush(newBrush);
      onBrushMove(nodesInBrush(newBrush));
    }

    const current = brushRef.current;
    const overBrush = !!(current && brushContains(current, pt));
    setCursorMove(overBrush);

    const nearestPhantom = !wasDragRef.current ? findNearestPhantom(pt) : null;
    setHoveredPhantom(nearestPhantom);
    setPhantomTooltip(
      nearestPhantom ? { phantom: nearestPhantom, clientX: e.clientX, clientY: e.clientY } : null,
    );
    onPhantomHover(nearestPhantom?.id ?? null);
    if (nearestPhantom) {
      setHovered(null);
      setTooltip(null);
      onHoverNode(null);
      cancelGistDwell();
      return;
    }

    const nearest = !wasDragRef.current ? findNearest(pt) : null;
    setHovered(nearest);
    setTooltip(nearest ? { node: nearest, clientX: e.clientX, clientY: e.clientY } : null);
    onHoverNode(nearest);

    if (gesture === "idle") {
      const hull = hullAt(pt) ?? hullLabelAt(pt);
      setHoveredGroupId(hull?.id ?? null);
      trackGistDwell(gistRegionAt(pt), e.clientX, e.clientY);
    } else {
      cancelGistDwell();
    }
  }

  function handleMouseUp(e: MouseEvent<SVGSVGElement>) {
    const gesture = gestureRef.current;
    const wasDrag = wasDragRef.current;
    const current = brushRef.current;

    gestureRef.current = "idle";
    drawOriginRef.current = null;
    moveOriginRef.current = null;
    panOriginRef.current = null;
    wasDragRef.current = false;

    if (gesture === "panning") return;

    if (gesture === "drawing") {
      if (wasDrag && current) {
        onBrushEnd(nodesInBrush(current));
      } else {
        const pt = svgPoint(e);
        const phantom = findNearestPhantom(pt);
        if (phantom) {
          onPhantomClick(phantom);
        } else {
          const nearest = findNearest(pt);
          if (nearest) onNodeClick(nearest);
        }
      }
    } else if (gesture === "moving" && current) {
      onBrushEnd(nodesInBrush(current));
    }
  }

  function handleContextMenu(e: MouseEvent<SVGSVGElement>) {
    const current = brushRef.current;
    const pt = svgPoint(e);
    if (current && brushContains(current, pt) && onBrushContextMenu) {
      e.preventDefault();
      onBrushContextMenu(nodesInBrush(current), e.clientX, e.clientY);
      return;
    }
    if (!current) {
      const nearest = findNearest(pt);
      if (nearest && onNodeContextMenu) {
        e.preventDefault();
        onNodeContextMenu(nearest, e.clientX, e.clientY);
        return;
      }
      const hull = hullAt(pt);
      if (hull) {
        const group = groups.find((g) => g.id === hull.id);
        if (group) {
          e.preventDefault();
          onGroupContextMenu(group, e.clientX, e.clientY);
        }
      }
    }
  }

  function handleMouseLeave() {
    const gesture = gestureRef.current;
    if (gesture === "panning") {
      gestureRef.current = "idle";
      panOriginRef.current = null;
      wasDragRef.current = false;
    } else if (gesture === "drawing") {
      gestureRef.current = "idle";
      drawOriginRef.current = null;
      wasDragRef.current = false;
      setBrush(null);
      onBrushEnd([]);
    } else if (gesture === "moving") {
      gestureRef.current = "idle";
      moveOriginRef.current = null;
      wasDragRef.current = false;
      const current = brushRef.current;
      if (current) onBrushEnd(nodesInBrush(current));
    }
    setHovered(null);
    setTooltip(null);
    setHoveredPhantom(null);
    setPhantomTooltip(null);
    setCursorMove(false);
    setHoveredGroupId(null);
    cancelGistDwell();
    onHoverNode(null);
    onPhantomHover(null);
  }

  const clipId = useId();

  const labelLayout = useMemo(() => {
    const plot: PlotRect = {
      left: PAD.left,
      right: PAD.left + plotW,
      top: PAD.top,
      bottom: PAD.top + plotH,
    };
    const sx = (nx: number) => (PAD.left + nx * plotW) * transform.k + transform.x;
    const sy = (ny: number) => (PAD.top + ny * plotH) * transform.k + transform.y;
    const priorityNodeIds = new Set<string>();
    for (const n of nodes) {
      if (litNodeIds.has(n.id) || (lensStances && lensStances[n.argumentId])) {
        priorityNodeIds.add(n.id);
      }
    }
    return buildLabelLayout({
      centroids,
      nodes,
      toSx: sx,
      toSy: sy,
      k: transform.k,
      plot,
      priorityNodeIds,
      nodeLabels,
    });
  }, [
    centroids,
    nodes,
    litNodeIds,
    lensStances,
    plotW,
    plotH,
    PAD.left,
    PAD.top,
    transform,
    nodeLabels,
  ]);

  const hulls = groups.flatMap((group) => {
    const points = group.members.map((n) => ({ x: toSx(n.x), y: toSy(n.y) }));
    const anchor = hullTop(points);
    const region = hullRegion(points, HULL_PAD);
    if (!anchor || !region) return [];
    const labelWidth =
      group.label.length * HULL_LABEL_FONT * HULL_LABEL_CHAR_WIDTH + HULL_LABEL_COUNT_WIDTH;
    const labelY = Math.max(PAD.top + HULL_LABEL_HIT_HEIGHT / 2 + 1, anchor.y - HULL_PAD - 7);
    const labelX = Math.min(
      PAD.left + plotW - HULL_LABEL_DISSOLVE_GAP,
      Math.max(PAD.left + labelWidth, anchor.x),
    );
    return [
      {
        id: group.id,
        label: group.label,
        count: group.members.length,
        region,
        area: regionArea(region),
        path: regionPath(region),
        anchor,
        labelWidth,
        labelX,
        labelY,
      },
    ];
  });

  const hullsRef = useRef(hulls);
  hullsRef.current = hulls;

  function hullAt(pt: { x: number; y: number }): (typeof hulls)[number] | null {
    const hits = hullsRef.current.filter((h) => regionContains(h.region, pt));
    if (hits.length === 0) return null;
    return hits.reduce((best, h) => (h.area < best.area ? h : best));
  }

  function gistRegionAt(pt: { x: number; y: number }): GistRegion | null {
    const hull = hullAt(pt) ?? hullLabelAt(pt);
    if (hull) {
      const group = groups.find((g) => g.id === hull.id);
      if (group) {
        return {
          key: `theme:${group.id}:${group.label}:${group.members.map((n) => n.id).join(",")}`,
          label: group.label,
          members: group.members,
        };
      }
    }
    const current = brushRef.current;
    if (!current || !brushContains(current, pt)) return null;
    const members = nodesInBrush(current);
    if (members.length < GIST_MIN_MEMBERS) return null;
    const ids = members.map((n) => n.id).join(",");
    return { key: `brush:${ids}`, label: "Selection", members };
  }

  function hullLabelAt(pt: { x: number; y: number }): (typeof hulls)[number] | null {
    return (
      hullsRef.current.find(
        (h) =>
          pt.x >= h.labelX - h.labelWidth &&
          pt.x <= h.labelX + HULL_LABEL_DISSOLVE_GAP &&
          Math.abs(pt.y - h.labelY) <= HULL_LABEL_HIT_HEIGHT / 2,
      ) ?? null
    );
  }

  const renameHull = renameRequestId ? hulls.find((h) => h.id === renameRequestId) : undefined;
  const renameHandledRef = useRef(onRenameRequestHandled);
  renameHandledRef.current = onRenameRequestHandled;

  useEffect(() => {
    if (!renameHull) return;
    setRenamingGroup({
      id: renameHull.id,
      label: renameHull.label,
      sx: renameHull.labelX,
      sy: renameHull.labelY,
    });
    renameHandledRef.current();
  }, [renameHull]);

  const interactionDim = brush ? 0.2 : hasHighlight || lensStances ? 0.45 : 0.95;
  const groupOpacity = labelLayout.groupOpacity * interactionDim;
  const gistOpacity = labelLayout.gistOpacity * (brush ? 0.3 : 1);
  const lostInSpace = transform.k > 1.2 && labelLayout.visibleNodeCount === 0;

  const crossHoverNode = useMemo(() => {
    const id = hoveredComponentId ?? citationHoverComponentId;
    if (!id) return null;
    return nodes.find((n) => n.id === id) ?? null;
  }, [hoveredComponentId, citationHoverComponentId, nodes]);

  const crossHoverMarker = (() => {
    if (!crossHoverNode) return null;
    const sx = toSx(crossHoverNode.x);
    const sy = toSy(crossHoverNode.y);
    if (!inPlotScreen(sx, sy)) return null;
    const rect = containerElRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const words = crossHoverNode.text.trim().split(/\s+/);
    const label = words.length > 6 ? `${words.slice(0, 6).join(" ")}…` : crossHoverNode.text.trim();
    return {
      x: rect.left + sx,
      y: rect.top + sy,
      componentType: crossHoverNode.componentType,
      label,
      flipX: sx > width / 2,
      flipY: sy > height - 44,
    };
  })();

  const lensCounts = useMemo(() => {
    if (!lensStances) return null;
    const support = new Set<string>();
    const attack = new Set<string>();
    for (const n of nodes) {
      const stance = lensStances[n.argumentId];
      if (!stance) continue;
      if (stance === "support" || stance === "mixed") support.add(n.argumentId);
      if (stance === "attack" || stance === "mixed") attack.add(n.argumentId);
    }
    return { support: support.size, attack: attack.size };
  }, [lensStances, nodes]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-card">
      <span
        className={`pointer-events-none absolute left-3 z-10 inline-flex items-center gap-1.5 ${PANEL_TITLE_CLASS} ${config.labelPosition === "bottom" ? "bottom-2" : "top-2"}`}
      >
        <span className="inline-flex items-center gap-1 text-foreground/70">
          {config.componentTypes.map((type) => (
            <KindMark key={type} type={type} size={15} letter />
          ))}
        </span>
        {config.label}
        {lensCounts ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-px text-[8px] tabular-nums">
            <span style={{ color: LENS_COLORS.support }} className="font-semibold">
              {lensCounts.support} support
            </span>
            <span className="text-muted-foreground/50">·</span>
            <span style={{ color: LENS_COLORS.attack }} className="font-semibold">
              {lensCounts.attack} oppose
            </span>
          </span>
        ) : (
          <PanelCompositionPill
            labelPosition={config.labelPosition === "bottom" ? "bottom" : "top"}
            composition={composition}
            filteredCount={filteredCount}
            filter={filter}
            onFilterChange={setFilter}
          />
        )}
      </span>

      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0"
        style={{ width, height }}
      />

      {width > 0 && height > 0 && (
        <svg
          ref={svgRef}
          width={width}
          height={height}
          style={{ cursor: cursorMove ? "move" : "crosshair", position: "absolute", inset: 0 }}
          className="select-none"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          onDoubleClick={handleDoubleClick}
          onContextMenu={handleContextMenu}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {xScale && xScale.attr.kind !== "semantic" && (
              <g style={{ pointerEvents: "none" }}>
                {xScale.ticks.map((t, i) => {
                  const sx = toSx(t.pos);
                  if (sx < PAD.left - 2 || sx > PAD.left + plotW + 2) return null;
                  return (
                    <g key={`xt-${i}`}>
                      <line
                        x1={sx}
                        y1={PAD.top}
                        x2={sx}
                        y2={PAD.top + plotH}
                        stroke="rgba(0,0,0,0.05)"
                        strokeWidth={1}
                      />
                      {xScale.ticks.length <= 10 && (
                        <text
                          x={sx}
                          y={config.labelPosition === "bottom" ? PAD.top + 4 : PAD.top + plotH - 3}
                          textAnchor="middle"
                          dominantBaseline={config.labelPosition === "bottom" ? "hanging" : "auto"}
                          fontSize={8}
                          paintOrder="stroke"
                          stroke="var(--color-card)"
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                          fill="var(--color-muted-foreground)"
                        >
                          {t.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            )}
            {yScale && yScale.attr.kind !== "semantic" && (
              <g style={{ pointerEvents: "none" }}>
                {yScale.ticks.map((t, i) => {
                  const sy = toSy(t.pos);
                  if (sy < PAD.top - 2 || sy > PAD.top + plotH + 2) return null;
                  return (
                    <g key={`yt-${i}`}>
                      <line
                        x1={PAD.left}
                        y1={sy}
                        x2={PAD.left + plotW}
                        y2={sy}
                        stroke="rgba(0,0,0,0.05)"
                        strokeWidth={1}
                      />
                      {yScale.ticks.length <= 12 && (
                        <text
                          x={PAD.left + 9}
                          y={sy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          transform={`rotate(-90 ${PAD.left + 9} ${sy})`}
                          fontSize={8}
                          paintOrder="stroke"
                          stroke="var(--color-card)"
                          strokeWidth={2.5}
                          strokeLinejoin="round"
                          fill="var(--color-muted-foreground)"
                        >
                          {t.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            )}
            {hulls.map((hull) => {
              const active = hoveredGroupId === hull.id;
              return (
                <g
                  key={hull.id}
                  style={{ transition: "opacity 0.2s ease" }}
                  opacity={brush ? 0.3 : 1}
                >
                  <path
                    d={hull.path}
                    fill={`color-mix(in oklch, ${GROUP_HUE} ${active ? 12 : 6}%, transparent)`}
                    stroke={`color-mix(in oklch, ${GROUP_HUE} ${active ? 70 : 40}%, transparent)`}
                    strokeWidth={active ? 1.5 : 1}
                    strokeDasharray="5 3"
                    style={{ pointerEvents: "none" }}
                  />
                  <g
                    style={{ cursor: "pointer" }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onMouseUp={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      const group = groups.find((g) => g.id === hull.id);
                      if (group) onGroupSelect(group);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenamingGroup({
                        id: hull.id,
                        label: hull.label,
                        sx: hull.labelX,
                        sy: hull.labelY,
                      });
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const group = groups.find((g) => g.id === hull.id);
                      if (group) onGroupContextMenu(group, e.clientX, e.clientY);
                    }}
                  >
                    <title>{`${hull.label} — ${hull.count} node${hull.count === 1 ? "" : "s"} · click to select, double-click to rename, right-click for more`}</title>
                    <rect
                      x={hull.labelX - hull.labelWidth}
                      y={hull.labelY - HULL_LABEL_HIT_HEIGHT / 2}
                      width={hull.labelWidth + 4}
                      height={HULL_LABEL_HIT_HEIGHT}
                      fill="transparent"
                    />
                    <text
                      x={hull.labelX}
                      y={hull.labelY}
                      textAnchor="end"
                      dominantBaseline="central"
                      fontSize={HULL_LABEL_FONT}
                      fontWeight={600}
                      paintOrder="stroke"
                      stroke="var(--color-card)"
                      strokeWidth={3.5}
                      strokeLinejoin="round"
                      fill={GROUP_HUE}
                    >
                      {hull.label}
                      <tspan dx={4} fontSize={8.5} fontWeight={400} fillOpacity={0.6}>
                        {hull.count}
                      </tspan>
                    </text>
                  </g>
                  <g
                    style={{ cursor: "pointer" }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onMouseUp={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onGroupRemove(hull.id);
                    }}
                  >
                    <title>{`Dissolve the "${hull.label}" theme`}</title>
                    <circle
                      cx={hull.labelX + 9}
                      cy={hull.labelY}
                      r={5.5}
                      fill="var(--color-card)"
                      stroke={`color-mix(in oklch, ${GROUP_HUE} ${active ? 70 : 35}%, transparent)`}
                      strokeWidth={1}
                    />
                    <path
                      d={`M ${hull.labelX + 6.6} ${hull.labelY - 2.4} l 4.8 4.8 M ${hull.labelX + 11.4} ${hull.labelY - 2.4} l -4.8 4.8`}
                      stroke={GROUP_HUE}
                      strokeWidth={1.3}
                      strokeLinecap="round"
                      opacity={active ? 1 : 0.6}
                    />
                  </g>
                </g>
              );
            })}
            {brush && (
              <rect
                x={toSx(brush.nx0)}
                y={toSy(brush.ny0)}
                width={toSx(brush.nx1) - toSx(brush.nx0)}
                height={toSy(brush.ny1) - toSy(brush.ny0)}
                fill="rgba(59,130,246,0.06)"
                stroke="rgba(59,130,246,0.5)"
                strokeWidth={1}
                strokeDasharray="3 2"
              />
            )}
            <g
              style={{ pointerEvents: "none", transition: "opacity 0.25s ease" }}
              opacity={groupOpacity}
              display={groupOpacity > 0.02 ? undefined : "none"}
            >
              {labelLayout.groups.map((l) => (
                <text
                  key={l.key}
                  x={l.sx - l.width / 2}
                  y={l.sy}
                  dominantBaseline="central"
                  fontSize={l.fontSize}
                  fontWeight={550}
                  paintOrder="stroke"
                  stroke="var(--color-card)"
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  fill="var(--color-foreground)"
                >
                  {l.text}
                  <tspan dx={4} fontSize={l.fontSize - 1.5} fontWeight={400} fillOpacity={0.55}>
                    {l.count}
                  </tspan>
                </text>
              ))}
            </g>
            <g
              style={{ pointerEvents: "none", transition: "opacity 0.25s ease" }}
              opacity={gistOpacity}
              display={gistOpacity > 0.02 ? undefined : "none"}
            >
              {labelLayout.gists.map((l) => (
                <text
                  key={l.id}
                  x={l.sx}
                  y={l.sy}
                  textAnchor={l.anchor}
                  dominantBaseline="central"
                  fontSize={9}
                  fontWeight={450}
                  paintOrder="stroke"
                  stroke="var(--color-card)"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  fill="var(--color-foreground)"
                  fillOpacity={0.78}
                >
                  {l.text}
                </text>
              ))}
            </g>
          </g>
        </svg>
      )}

      {crossHoverMarker &&
        createPortal(
          <div
            className="pointer-events-none"
            style={{
              position: "fixed",
              left: crossHoverMarker.x,
              top: crossHoverMarker.y,
              zIndex: 9999,
            }}
          >
            <span className="absolute -translate-x-1/2 -translate-y-1/2">
              <span
                className="block h-9 w-9 animate-ping rounded-full"
                style={{
                  background: "var(--color-primary)",
                  opacity: 0.28,
                  animationDuration: "1.1s",
                }}
              />
            </span>
            <svg
              width={26}
              height={26}
              viewBox="0 0 26 26"
              className="absolute -translate-x-1/2 -translate-y-1/2"
              aria-hidden
            >
              <path
                d={markPath(TOULMIN_SHAPES[crossHoverMarker.componentType], 13, 13, markRadius(24))}
                fill="none"
                stroke="var(--color-card)"
                strokeWidth={5}
                strokeLinejoin="round"
              />
              <path
                d={markPath(TOULMIN_SHAPES[crossHoverMarker.componentType], 13, 13, markRadius(24))}
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth={2.25}
                strokeLinejoin="round"
              />
            </svg>
            <span
              className="absolute max-w-[190px] truncate rounded-md border bg-card px-1.5 py-0.5 text-[9px] font-semibold shadow-sm"
              style={{
                color: "var(--color-foreground)",
                borderColor: "color-mix(in oklch, var(--color-primary) 45%, transparent)",
                left: crossHoverMarker.flipX ? undefined : 14,
                right: crossHoverMarker.flipX ? 14 : undefined,
                top: crossHoverMarker.flipY ? undefined : 12,
                bottom: crossHoverMarker.flipY ? 12 : undefined,
              }}
            >
              {crossHoverMarker.label}
            </span>
          </div>,
          document.body,
        )}

      {lostInSpace && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="gw-fade-in rounded-full border border-border bg-card/90 px-2.5 py-1 text-[9px] font-medium text-muted-foreground shadow-sm">
            No points in view — double-click to reset
          </span>
        </div>
      )}

      {colorScale && colorScale.legend.length > 0 && (
        <div
          className={`absolute right-2 z-20 flex max-w-[48%] flex-col gap-0.5 rounded-md border bg-card/90 px-1.5 py-1 shadow-sm backdrop-blur ${
            config.labelPosition === "bottom" ? "bottom-9" : "top-9"
          }`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {colorScale.continuous ? (
            <div className="flex items-center gap-1">
              <span className="text-[8px] tabular-nums text-muted-foreground">
                {colorScale.legend[0].label}
              </span>
              <span
                className="h-1.5 w-14 rounded-full"
                style={{
                  background: `linear-gradient(to right, ${colorScale.legend[0].color}, ${colorScale.legend[colorScale.legend.length - 1].color})`,
                }}
              />
              <span className="text-[8px] tabular-nums text-muted-foreground">
                {colorScale.legend[colorScale.legend.length - 1].label}
              </span>
            </div>
          ) : (
            <>
              {colorScale.legend.slice(0, 7).map((entry) => {
                const active = colorFilter === entry.key;
                const dim = colorFilter !== null && !active;
                return (
                  <button
                    key={entry.key}
                    onClick={() => setColorFilter(active ? null : entry.key)}
                    title={`Filter to ${entry.label}`}
                    className={`flex items-center gap-1 rounded px-0.5 text-left text-[9px] transition-opacity hover:bg-accent ${
                      dim ? "opacity-40" : ""
                    }`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: entry.color,
                        outline: active ? `1.5px solid ${entry.color}` : "none",
                        outlineOffset: 1,
                      }}
                    />
                    <span className="truncate text-foreground/80">{entry.label}</span>
                  </button>
                );
              })}
              {colorScale.legend.length > 7 && (
                <span className="px-0.5 text-[8px] text-muted-foreground">
                  +{colorScale.legend.length - 7} more
                </span>
              )}
            </>
          )}
        </div>
      )}

      {transform.k > 1.01 && (
        <button
          type="button"
          onClick={handleDoubleClick}
          className={`absolute right-2 z-20 rounded-md border border-border bg-card/90 px-1.5 py-0.5 text-[9px] font-medium tabular-nums text-muted-foreground shadow-sm hover:text-foreground ${config.labelPosition === "bottom" ? "top-2" : "bottom-2"}`}
        >
          {transform.k.toFixed(1)}× · reset
        </button>
      )}

      {renamingGroup && (
        <input
          autoFocus
          defaultValue={renamingGroup.label}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            onGroupRename(renamingGroup.id, e.target.value);
            setRenamingGroup(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              onGroupRename(renamingGroup.id, e.currentTarget.value);
              setRenamingGroup(null);
            } else if (e.key === "Escape") {
              setRenamingGroup(null);
            }
          }}
          className="absolute z-30 w-[140px] -translate-x-1/2 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground shadow-md outline-none focus:ring-1 focus:ring-ring"
          style={{
            left: renamingGroup.sx,
            top: Math.max(2, renamingGroup.sy - 18),
          }}
        />
      )}

      {tooltip && nodeTooltipVisible && (
        <NodeTooltip
          node={tooltip.node}
          doc={documentMap.get(tooltip.node.documentId)}
          clientX={tooltip.clientX}
          clientY={tooltip.clientY}
        />
      )}

      {phantomTooltip && (
        <PhantomTooltip
          phantom={phantomTooltip.phantom}
          clientX={phantomTooltip.clientX}
          clientY={phantomTooltip.clientY}
        />
      )}

      {gistTooltip && (
        <RegionGistTooltip
          region={gistTooltip.region}
          clientX={gistTooltip.clientX}
          clientY={gistTooltip.clientY}
        />
      )}
    </div>
  );
}
