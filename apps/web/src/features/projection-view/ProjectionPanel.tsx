import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent } from "react";
import { PANEL_TITLE_CLASS } from "@/lib/constants";
import { useElementSize } from "@/lib/hooks/use-element-size";
import { KindMark } from "@/components/KindMark";
import type { Document } from "@/lib/types";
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
import { regionContains } from "./hull";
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
import { AxisTicks } from "./AxisTicks";
import { ColorLegend } from "./ColorLegend";
import { CrossHoverMarker } from "./CrossHoverMarker";
import { drawPanel, LENS_COLORS } from "./draw-panel";
import {
  HULL_LABEL_DISSOLVE_GAP,
  HULL_LABEL_HIT_HEIGHT,
  layoutHulls,
  type PanelHull,
} from "./hull-layout";
import { HullLayer } from "./HullLayer";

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
const DRAG_THRESHOLD = 5;
const GIST_DWELL_MS = 1400;
const GIST_MOVE_TOLERANCE = 8;
const GIST_MIN_MEMBERS = 2;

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
  }, [resetKey, cancelGistDwell]);

  function setBrush(b: BrushRect | null) {
    brushRef.current = b;
    setBrushState(b);
  }

  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = Math.max(1, height - PAD.top - PAD.bottom);

  const plot: PlotRect = useMemo(
    () => ({
      left: PAD.left,
      right: PAD.left + plotW,
      top: PAD.top,
      bottom: PAD.top + plotH,
    }),
    [PAD, plotW, plotH],
  );
  const bounds: ZoomBounds = useMemo(() => ({ minK: 1, maxK: 8, ...plot }), [plot]);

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
    setTransform((t) => clampTransform(t, bounds));
  }, [bounds]);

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

    drawPanel(ctx, {
      space: config.id,
      nodes,
      phantoms,
      plot,
      toSx: (nx) => (PAD.left + nx * plotW) * transform.k + transform.x,
      toSy: (ny) => (PAD.top + ny * plotH) * transform.k + transform.y,
      colorScale,
      filter,
      colorFilter,
      lensStances,
      litNodeIds,
      agentHighlightedIds,
      citationHoverComponentId,
      hoverArgumentId,
      hoverLitNodeIds,
      hoveredDocumentId,
      hoveredComponentId,
      hoveredNodeId: hovered?.id ?? null,
      hoveredPhantomId: hoveredPhantom?.id ?? null,
      hoveredWorkspaceNodeId,
      groundedPhantomIds,
      hasHighlight,
    });
  }, [
    nodes,
    width,
    height,
    plotW,
    plotH,
    plot,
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
          else onBrushEnd([]);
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
      const drawn = wasDragRef.current ? brushRef.current : null;
      gestureRef.current = "idle";
      drawOriginRef.current = null;
      wasDragRef.current = false;
      if (drawn) onBrushEnd(nodesInBrush(drawn));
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
    plot,
    plotW,
    plotH,
    PAD.left,
    PAD.top,
    transform,
    nodeLabels,
  ]);

  const hulls = layoutHulls(groups, toSx, toSy, plot);

  const hullsRef = useRef(hulls);
  hullsRef.current = hulls;

  function hullAt(pt: { x: number; y: number }): PanelHull | null {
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

  function hullLabelAt(pt: { x: number; y: number }): PanelHull | null {
    return (
      hullsRef.current.find(
        (h) =>
          pt.x >= h.labelX - h.labelWidth &&
          pt.x <= h.labelX + HULL_LABEL_DISSOLVE_GAP &&
          Math.abs(pt.y - h.labelY) <= HULL_LABEL_HIT_HEIGHT / 2,
      ) ?? null
    );
  }

  const startRename = useCallback((hull: PanelHull) => {
    setRenamingGroup({ id: hull.id, label: hull.label, sx: hull.labelX, sy: hull.labelY });
  }, []);

  const withGroup = (act: (group: PanelGroupView) => void) => (id: string) => {
    const group = groups.find((g) => g.id === id);
    if (group) act(group);
  };

  const renameHull = renameRequestId ? hulls.find((h) => h.id === renameRequestId) : undefined;
  const renameHandledRef = useRef(onRenameRequestHandled);
  renameHandledRef.current = onRenameRequestHandled;

  useEffect(() => {
    if (!renameHull) return;
    startRename(renameHull);
    renameHandledRef.current();
  }, [renameHull, startRename]);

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
            <AxisTicks
              xScale={xScale}
              yScale={yScale}
              toSx={toSx}
              toSy={toSy}
              plot={plot}
              labelPosition={config.labelPosition}
            />
            <HullLayer
              hulls={hulls}
              hoveredId={hoveredGroupId}
              dimmed={brush !== null}
              onSelect={withGroup(onGroupSelect)}
              onRemove={onGroupRemove}
              onRename={startRename}
              onContextMenu={(id, x, y) =>
                withGroup((group) => onGroupContextMenu(group, x, y))(id)
              }
            />
            {brush && (
              <rect
                x={toSx(brush.nx0)}
                y={toSy(brush.ny0)}
                width={toSx(brush.nx1) - toSx(brush.nx0)}
                height={toSy(brush.ny1) - toSy(brush.ny0)}
                fill="color-mix(in oklch, var(--color-primary) 6%, transparent)"
                stroke="color-mix(in oklch, var(--color-primary) 50%, transparent)"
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

      {crossHoverMarker && <CrossHoverMarker {...crossHoverMarker} />}

      {lostInSpace && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="gw-fade-in rounded-full border border-border bg-card/90 px-2.5 py-1 text-[9px] font-medium text-muted-foreground shadow-sm">
            No points in view — double-click to reset
          </span>
        </div>
      )}

      {colorScale && colorScale.legend.length > 0 && (
        <ColorLegend
          scale={colorScale}
          filter={colorFilter}
          onFilterChange={setColorFilter}
          labelPosition={config.labelPosition}
        />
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
