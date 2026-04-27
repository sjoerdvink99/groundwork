import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useArgumentGraph } from "@/features/argument-graph/api";
import { useDocuments } from "@/features/corpus/api";
import { isRunActive, useLatestPipelineRun } from "@/features/pipeline/api";
import { SubstrateEmptyState } from "./SubstrateEmptyState";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { useUIStore } from "@/stores/ui-store";
import { useLensStore } from "@/stores/lens-store";
import { useElementSize } from "@/lib/hooks/use-element-size";
import type { Document, SubstrateSpace, ToulminComponentType, ToulminEdgeType } from "@/lib/types";
import { ProjectionPanel } from "./ProjectionPanel";
import { ProjectionSettings } from "./ProjectionSettings";
import { AxisControl, ColorControl } from "./AxisControls";
import { projectNodes, encodePanel, type EncodedPanel } from "./layout";
import {
  availableAttributes,
  DEFAULT_ENCODING,
  type AttributeDef,
  type EncodeContext,
} from "./attributes";
import { usePhantoms, type PhantomNode } from "./phantoms";
import type { Transform } from "./zoom";
import type { PanelConfig, ProjectedNode } from "./types";
import { CrossSpaceEdgeOverlay } from "./CrossSpaceEdgeOverlay";
import { computeProjectedEdges } from "./cross-space-edges";
import { isCorpusRelation } from "@/lib/grammar";
import { ManualEdgeOverlay } from "./ManualEdgeOverlay";
import { StanceEdgeOverlay } from "./StanceEdgeOverlay";
import { RelationLegend } from "./RelationLegend";
import { groundedPhantomIds, relationsForPhantom, stanceRelations } from "./stance-edges";
import { BrushContextMenu } from "./BrushContextMenu";
import { ThemeContextMenu } from "./ThemeContextMenu";
import { nextThemePosition } from "@/features/workspace/theme-layout";
import { addArgumentContext, addComponents, type AddableComponent } from "@/features/workspace/add";
import {
  useWorkspaceStore,
  type ManualEdge,
  type SemanticGroup,
  type ThemeNode,
  type WorkspaceResult,
  type WorkspaceNode,
} from "@/stores/workspace-store";
import {
  buildArgToCluster,
  buildClusterInfo,
  computeCentroids,
  type ClusterCentroid,
  type ClusterInfo,
} from "./clusters";
import { topTermsPerGroup } from "./tfidf";
import { dominantClusterLabel, groupsForPanel, spaceForNodes, type PanelGroupView } from "./groups";

const PANELS: PanelConfig[] = [
  { id: "claims", label: "Claims", componentTypes: ["claim"] },
  { id: "evidence", label: "Evidence", componentTypes: ["grounds", "backing"] },
  { id: "warrants", label: "Warrants", componentTypes: ["warrant"], labelPosition: "bottom" },
  {
    id: "qualifiers",
    label: "Qualifiers & Rebuttals",
    componentTypes: ["qualifier", "rebuttal"],
    labelPosition: "bottom",
  },
];

const PANEL_BORDERS: React.CSSProperties[] = [
  { borderRight: "1px solid rgba(0,0,0,0.06)", borderBottom: "1px solid rgba(0,0,0,0.06)" },
  { borderBottom: "1px solid rgba(0,0,0,0.06)" },
  { borderRight: "1px solid rgba(0,0,0,0.06)" },
  {},
];

const EMPTY_SET: Set<string> = new Set();
const EMPTY_LABELS: Map<string, string> = new Map();
const EMPTY_NODES: WorkspaceNode[] = [];
const EMPTY_EDGES: ManualEdge[] = [];
const EMPTY_GROUPS: SemanticGroup[] = [];
const EMPTY_THEME_NODES: ThemeNode[] = [];
const EMPTY_RESULTS: WorkspaceResult[] = [];

interface Props {
  corpusId: string | null;
}

export function ProjectionView({ corpusId }: Props) {
  const { data, isLoading, isError } = useArgumentGraph(corpusId ?? "");
  const { data: documents } = useDocuments(corpusId ?? "");
  const { data: pipelineRun } = useLatestPipelineRun(corpusId ?? "");

  const documentMap = useMemo<Map<string, Document>>(
    () => new Map((documents ?? []).map((d) => [d.id, d])),
    [documents],
  );

  const argToCluster = useMemo(
    () => (data ? buildArgToCluster(data.nodes) : new Map<string, string>()),
    [data],
  );

  const clusterInfo = useMemo(() => {
    if (!data) return new Map<string, ClusterInfo>();
    const base = buildClusterInfo(data.topic_clusters);
    const docs = new Map<string, string>();
    for (const n of data.nodes) {
      const clusterId = argToCluster.get(n.argument_id);
      if (!clusterId) continue;
      docs.set(clusterId, `${docs.get(clusterId) ?? ""} ${n.text}`);
    }
    const labels = topTermsPerGroup(docs, 2);
    const merged = new Map<string, ClusterInfo>();
    for (const [id, info] of base) merged.set(id, { ...info, label: labels.get(id) ?? info.label });
    return merged;
  }, [data, argToCluster]);

  const visibleComponents = useUIStore((s) => s.visibleComponents);
  const selectionScope = useUIStore((s) => s.selectionScope);
  const showEdges = useUIStore((s) => s.showEdges);
  const showCorpusRelations = useUIStore((s) => s.showCorpusRelations);
  const panelEncodings = useUIStore((s) => s.panelEncodings);
  const setPanelAxis = useUIStore((s) => s.setPanelAxis);
  const setPanelColor = useUIStore((s) => s.setPanelColor);

  const selectedArgumentIds = useSelectionStore((s) => s.selectedArgumentIds);
  const selectedComponentIds = useSelectionStore((s) => s.selectedComponentIds);
  const agentHighlightedIds = useSelectionStore((s) => s.agentHighlightedIds);
  const citationHoverComponentId = useSelectionStore((s) => s.citationHoverComponentId);
  const hoveredDocumentId = useSelectionStore((s) => s.hoveredDocumentId);
  const hoveredComponentId = useSelectionStore((s) => s.hoveredComponentId);
  const hoveredArgumentId = useSelectionStore((s) => s.hoveredArgumentId);
  const hoveredWorkspaceNodeId = useSelectionStore((s) => s.hoveredWorkspaceNodeId);
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const setHoveredArgument = useSelectionStore((s) => s.setHoveredArgument);
  const setHoveredWorkspaceNode = useSelectionStore((s) => s.setHoveredWorkspaceNode);

  const lens = useLensStore((s) => s.lens);
  const setLens = useLensStore((s) => s.setLens);
  const phantomsBySpace = usePhantoms(corpusId ?? "");

  const workspaceNodes = useWorkspaceStore(
    (s) => s.workspaces[corpusId ?? ""]?.nodes ?? EMPTY_NODES,
  );
  const manualEdges = useWorkspaceStore((s) => s.workspaces[corpusId ?? ""]?.edges ?? EMPTY_EDGES);
  const workspaceResults = useWorkspaceStore(
    (s) => s.workspaces[corpusId ?? ""]?.results ?? EMPTY_RESULTS,
  );
  const groups = useWorkspaceStore((s) => s.workspaces[corpusId ?? ""]?.groups ?? EMPTY_GROUPS);
  const themeNodes = useWorkspaceStore(
    (s) => s.workspaces[corpusId ?? ""]?.themeNodes ?? EMPTY_THEME_NODES,
  );
  const createGroup = useWorkspaceStore((s) => s.createGroup);
  const renameGroup = useWorkspaceStore((s) => s.renameGroup);
  const removeGroup = useWorkspaceStore((s) => s.removeGroup);
  const addThemeNode = useWorkspaceStore((s) => s.addThemeNode);

  const openDetail = useArgumentDetailStore((s) => s.open);

  const allStanceRelations = useMemo(() => stanceRelations(workspaceResults), [workspaceResults]);
  const groundedPhantoms = useMemo(
    () => groundedPhantomIds(allStanceRelations),
    [allStanceRelations],
  );
  const focusedStanceRelations = useMemo(
    () => relationsForPhantom(allStanceRelations, hoveredWorkspaceNodeId),
    [allStanceRelations, hoveredWorkspaceNodeId],
  );

  const {
    ref: containerRef,
    width: containerW,
    height: containerH,
  } = useElementSize<HTMLDivElement>();

  const panelBrushesRef = useRef<Map<string, ProjectedNode[]>>(new Map());
  const [brushResetKey, setBrushResetKey] = useState(0);
  const [panelTransforms, setPanelTransforms] = useState<Record<string, Transform>>({});
  const [hoverFocusNodeId, setHoverFocusNodeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    nodes: ProjectedNode[];
    x: number;
    y: number;
  } | null>(null);
  const [themeMenu, setThemeMenu] = useState<{
    group: PanelGroupView;
    x: number;
    y: number;
  } | null>(null);
  const [renameRequestId, setRenameRequestId] = useState<string | null>(null);

  useEffect(() => {
    panelBrushesRef.current = new Map();
    setBrushResetKey((k) => k + 1);
  }, [corpusId]);

  const basePanelNodes = useMemo(() => {
    if (!data) return new Map<string, ProjectedNode[]>();
    const filtered = data.nodes.filter(
      (n) => visibleComponents[n.component_type as ToulminComponentType],
    );
    return new Map(PANELS.map((p) => [p.id, projectNodes(filtered, p.componentTypes)]));
  }, [data, visibleComponents]);

  const encodeCtx = useMemo<EncodeContext>(
    () => ({
      lensStances: lens?.stanceByArgument ?? null,
      clusterOf: (n) => argToCluster.get(n.argumentId) ?? null,
      clusterLabel: (id) => clusterInfo.get(id)?.label ?? "Topic",
      documentLabel: (id) => {
        const d = documentMap.get(id);
        return d?.title || d?.filename || "Document";
      },
    }),
    [argToCluster, clusterInfo, lens, documentMap],
  );

  const encodedPanels = useMemo(() => {
    const m = new Map<string, EncodedPanel>();
    for (const p of PANELS) {
      const base = basePanelNodes.get(p.id) ?? [];
      const enc = panelEncodings[p.id as SubstrateSpace] ?? DEFAULT_ENCODING;
      m.set(p.id, encodePanel(base, enc, encodeCtx));
    }
    return m;
  }, [basePanelNodes, panelEncodings, encodeCtx]);

  const panelNodes = useMemo(() => {
    const m = new Map<string, ProjectedNode[]>();
    for (const [id, ep] of encodedPanels) m.set(id, ep.nodes);
    return m;
  }, [encodedPanels]);

  const nodeLabelsByPanel = useMemo(() => {
    const m = new Map<string, Map<string, string>>();
    for (const [id, base] of basePanelNodes) {
      m.set(id, topTermsPerGroup(new Map(base.map((n) => [n.id, n.text])), 3));
    }
    return m;
  }, [basePanelNodes]);

  const axisOptionsByPanel = useMemo(() => {
    const m = new Map<string, AttributeDef[]>();
    for (const p of PANELS) {
      m.set(
        p.id,
        availableAttributes(p.id as SubstrateSpace, basePanelNodes.get(p.id) ?? [], encodeCtx),
      );
    }
    return m;
  }, [basePanelNodes, encodeCtx]);

  const allNodes = useMemo(() => Array.from(panelNodes.values()).flat(), [panelNodes]);

  const panelCentroids = useMemo(() => {
    const result = new Map<string, ClusterCentroid[]>();
    for (const panel of PANELS) {
      result.set(
        panel.id,
        computeCentroids(panelNodes.get(panel.id) ?? [], argToCluster, clusterInfo),
      );
    }
    return result;
  }, [panelNodes, argToCluster, clusterInfo]);

  const panelGroups = useMemo(() => {
    const result = new Map<string, PanelGroupView[]>();
    for (const panel of PANELS) {
      result.set(
        panel.id,
        groupsForPanel(groups, panel.id as SubstrateSpace, panelNodes.get(panel.id) ?? []),
      );
    }
    return result;
  }, [groups, panelNodes]);

  const graphEdges = useMemo(() => {
    if (!data) return [];
    if (showCorpusRelations) return data.edges;
    return data.edges.filter((e) => !isCorpusRelation(e.edge_type));
  }, [data, showCorpusRelations]);

  const adjacency = useMemo(() => {
    const m = new Map<string, string[]>();
    const link = (from: string, to: string) => {
      const list = m.get(from);
      if (list) list.push(to);
      else m.set(from, [to]);
    };
    for (const e of graphEdges) {
      link(e.source_id, e.target_id);
      link(e.target_id, e.source_id);
    }
    return m;
  }, [graphEdges]);

  const litNodeIds = useMemo(() => {
    const lit = new Set<string>();
    if (selectedArgumentIds.size === 0) return lit;
    if (selectionScope === "argument" || selectedComponentIds.size === 0) {
      for (const n of allNodes) if (selectedArgumentIds.has(n.argumentId)) lit.add(n.id);
    } else if (selectionScope === "node") {
      for (const id of selectedComponentIds) lit.add(id);
    } else {
      for (const id of selectedComponentIds) {
        lit.add(id);
        for (const nb of adjacency.get(id) ?? []) lit.add(nb);
      }
    }
    return lit;
  }, [allNodes, selectedArgumentIds, selectedComponentIds, selectionScope, adjacency]);

  const hoverAdjacentIds = useMemo(() => {
    if (!hoverFocusNodeId) return null;
    const lit = new Set<string>([hoverFocusNodeId]);
    for (const neighbor of adjacency.get(hoverFocusNodeId) ?? []) lit.add(neighbor);
    return lit;
  }, [hoverFocusNodeId, adjacency]);

  const edgeVisibility = useMemo(() => {
    if (!showEdges) {
      return { selectionNodeIds: EMPTY_SET, litNodeIds: EMPTY_SET, focusNodeId: null };
    }
    if (hoverAdjacentIds) {
      const lit = new Set(litNodeIds);
      for (const id of hoverAdjacentIds) lit.add(id);
      return { selectionNodeIds: litNodeIds, litNodeIds: lit, focusNodeId: hoverFocusNodeId };
    }
    if (!hoveredArgumentId) {
      return { selectionNodeIds: litNodeIds, litNodeIds, focusNodeId: null };
    }
    const lit = new Set(litNodeIds);
    for (const n of allNodes) if (n.argumentId === hoveredArgumentId) lit.add(n.id);
    return { selectionNodeIds: litNodeIds, litNodeIds: lit, focusNodeId: null };
  }, [showEdges, hoveredArgumentId, hoverAdjacentIds, hoverFocusNodeId, litNodeIds, allNodes]);

  const projectedEdges = useMemo(
    () =>
      containerW > 0 && containerH > 0
        ? computeProjectedEdges(
            graphEdges,
            panelNodes,
            edgeVisibility,
            containerW,
            containerH,
            panelTransforms,
          )
        : [],
    [graphEdges, panelNodes, edgeVisibility, containerW, containerH, panelTransforms],
  );

  const drawnCorpusRelations = useMemo(() => {
    const kinds = new Set<ToulminEdgeType>();
    for (const edge of projectedEdges) if (edge.family === "relation") kinds.add(edge.relation);
    return [...kinds];
  }, [projectedEdges]);

  const suppressTooltip = litNodeIds.size > 0 && showEdges;

  function syncBrushSelection() {
    const brushes = [...panelBrushesRef.current.values()].filter((b) => b.length > 0);
    if (brushes.length === 0) {
      clearSelection();
      return;
    }
    const argSets = brushes.map((nodes) => new Set<string>(nodes.map((n) => n.argumentId)));
    const args = argSets.reduce<Set<string>>((acc, set, i) => {
      if (i === 0) return set;
      const next = new Set<string>();
      for (const a of acc) if (set.has(a)) next.add(a);
      return next;
    }, new Set<string>());
    if (args.size === 0) {
      selectArguments([]);
      setSelectedComponentIds([]);
      return;
    }
    const components = brushes.flat().filter((n) => args.has(n.argumentId));
    selectArguments([...args]);
    setSelectedComponentIds(components.map((n) => n.id));
  }

  function handleBrushEnd(panelId: string, nodes: ProjectedNode[]) {
    if (nodes.length === 0) panelBrushesRef.current.delete(panelId);
    else panelBrushesRef.current.set(panelId, nodes);
    syncBrushSelection();
  }

  function handleBrushMove(panelId: string, nodes: ProjectedNode[]) {
    if (nodes.length === 0) panelBrushesRef.current.delete(panelId);
    else panelBrushesRef.current.set(panelId, nodes);
    syncBrushSelection();
  }

  function handleNodeClick(node: ProjectedNode) {
    panelBrushesRef.current = new Map();
    setBrushResetKey((k) => k + 1);
    selectArgument(node.argumentId);
    setSelectedComponentIds([node.id]);
  }

  function handleOpenDetail(node: ProjectedNode) {
    selectArgument(node.argumentId);
    setSelectedComponentIds([node.id]);
    openDetail(node.argumentId, node.componentType);
  }

  function handleNodeContextMenu(node: ProjectedNode, x: number, y: number) {
    setContextMenu({ nodes: [node], x, y });
  }

  function handlePhantomClick(phantom: PhantomNode) {
    panelBrushesRef.current = new Map();
    setBrushResetKey((k) => k + 1);
    selectArguments([...new Set(phantom.neighbors.map((n) => n.argument_id))]);
    setSelectedComponentIds(phantom.neighbors.map((n) => n.component_id));
  }

  function handleCreateGroup(menuNodes: ProjectedNode[]) {
    const space = spaceForNodes(menuNodes);
    if (!space || !corpusId || !data) return;
    const label =
      dominantClusterLabel(
        menuNodes,
        buildArgToCluster(data.nodes),
        buildClusterInfo(data.topic_clusters),
      ) ?? `Theme ${groups.length + 1}`;
    createGroup(corpusId, {
      label,
      space,
      componentIds: menuNodes.map((n) => n.id),
      argumentIds: [...new Set(menuNodes.map((n) => n.argumentId))],
    });
  }

  function handleGroupSelect(group: PanelGroupView) {
    panelBrushesRef.current = new Map();
    setBrushResetKey((k) => k + 1);
    selectArguments([...new Set(group.members.map((n) => n.argumentId))]);
    setSelectedComponentIds(group.members.map((n) => n.id));
  }

  function handleAddThemeToWorkspace(groupId: string) {
    if (!corpusId) return;
    addThemeNode(corpusId, groupId, nextThemePosition(themeNodes));
  }

  function handleAddThemeMembers(group: PanelGroupView) {
    if (!corpusId) return;
    addComponents(
      corpusId,
      group.members.map((n) => ({
        componentId: n.id,
        argumentId: n.argumentId,
        componentType: n.componentType,
        text: n.text,
      })),
    );
  }

  function handleAddToWorkspace(menuNodes: ProjectedNode[], withContext: boolean) {
    if (withContext && data) {
      const argumentIds = [...new Set(menuNodes.map((n) => n.argumentId))];
      for (const argumentId of argumentIds) {
        const components: AddableComponent[] = data.nodes
          .filter((n) => n.argument_id === argumentId)
          .map((n) => ({
            componentId: n.id,
            argumentId: n.argument_id,
            componentType: n.component_type,
            text: n.text,
          }));
        addArgumentContext(corpusId ?? "", components);
      }
      return;
    }
    addComponents(
      corpusId ?? "",
      menuNodes.map((n) => ({
        componentId: n.id,
        argumentId: n.argumentId,
        componentType: n.componentType,
        text: n.text,
      })),
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-destructive">
        Failed to load argument graph.
      </div>
    );
  }

  if (!data?.nodes.length && corpusId) {
    return (
      <SubstrateEmptyState
        documentCount={documents?.length ?? 0}
        run={pipelineRun}
        running={isRunActive(pipelineRun)}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative grid h-full min-h-0 overflow-hidden"
      style={{ gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr 1fr" }}
      onClick={() => {
        if (panelBrushesRef.current.size === 0) clearSelection();
      }}
    >
      {PANELS.map((panel, i) => {
        const space = panel.id as SubstrateSpace;
        const encoded = encodedPanels.get(panel.id);
        const encoding = panelEncodings[space] ?? DEFAULT_ENCODING;
        const axisOptions = axisOptionsByPanel.get(panel.id) ?? [];
        const colorOptions = axisOptions.filter((a) => a.kind !== "semantic");
        const bottomLabeled = panel.labelPosition === "bottom";
        return (
          <div key={panel.id} className="relative min-h-0 overflow-hidden" style={PANEL_BORDERS[i]}>
            <ProjectionPanel
              config={panel}
              nodes={panelNodes.get(panel.id) ?? []}
              xScale={encoded?.xScale ?? null}
              yScale={encoded?.yScale ?? null}
              colorScale={encoded?.colorScale ?? null}
              nodeLabels={nodeLabelsByPanel.get(panel.id) ?? EMPTY_LABELS}
              documentMap={documentMap}
              centroids={panelCentroids.get(panel.id) ?? []}
              litNodeIds={litNodeIds}
              agentHighlightedIds={agentHighlightedIds}
              citationHoverComponentId={citationHoverComponentId}
              hoverArgumentId={hoveredArgumentId}
              hoverLitNodeIds={hoverAdjacentIds}
              hoveredDocumentId={hoveredDocumentId}
              hoveredComponentId={hoveredComponentId}
              phantoms={phantomsBySpace.get(panel.id as SubstrateSpace) ?? []}
              groundedPhantomIds={groundedPhantoms}
              lensStances={lens?.stanceByArgument ?? null}
              hoveredWorkspaceNodeId={hoveredWorkspaceNodeId}
              suppressTooltip={suppressTooltip}
              resetKey={brushResetKey}
              groups={panelGroups.get(panel.id) ?? []}
              onGroupSelect={handleGroupSelect}
              onGroupRename={(id, label) => corpusId && renameGroup(corpusId, id, label)}
              onGroupRemove={(id) => corpusId && removeGroup(corpusId, id)}
              onGroupContextMenu={(group, x, y) => setThemeMenu({ group, x, y })}
              renameRequestId={renameRequestId}
              onRenameRequestHandled={() => setRenameRequestId(null)}
              onNodeClick={handleNodeClick}
              onHoverNode={(node) => {
                setHoveredArgument(node?.argumentId ?? null);
                setHoverFocusNodeId(node?.id ?? null);
              }}
              onPhantomHover={setHoveredWorkspaceNode}
              onPhantomClick={handlePhantomClick}
              onTransformChange={(t) =>
                setPanelTransforms((prev) =>
                  prev[panel.id] === t ? prev : { ...prev, [panel.id]: t },
                )
              }
              onBrushEnd={(nodes) => handleBrushEnd(panel.id, nodes)}
              onBrushMove={(nodes) => handleBrushMove(panel.id, nodes)}
              onBrushContextMenu={(nodes, x, y) => setContextMenu({ nodes, x, y })}
              onNodeContextMenu={handleNodeContextMenu}
            />
            <AxisControl
              axis="x"
              current={encoding.x}
              options={axisOptions}
              onSelect={(attr) => setPanelAxis(space, "x", attr)}
              openUp={!bottomLabeled}
              className={
                bottomLabeled
                  ? "top-1.5 left-1/2 -translate-x-1/2"
                  : "bottom-1.5 left-1/2 -translate-x-1/2"
              }
            />
            <AxisControl
              axis="y"
              current={encoding.y}
              options={axisOptions}
              onSelect={(attr) => setPanelAxis(space, "y", attr)}
              className="left-1.5 top-1/2 -translate-y-1/2"
            />
            <ColorControl
              current={encoding.color}
              options={colorOptions}
              onSelect={(c) => setPanelColor(space, c)}
              openUp={bottomLabeled}
              className={
                bottomLabeled ? "bottom-2 right-2" : i === 1 ? "top-2 right-11" : "top-2 right-2"
              }
            />
          </div>
        );
      })}
      <CrossSpaceEdgeOverlay edges={projectedEdges} width={containerW} height={containerH} />
      {containerW > 0 && containerH > 0 && (
        <StanceEdgeOverlay
          relations={focusedStanceRelations}
          phantomsBySpace={phantomsBySpace}
          panelNodes={panelNodes}
          width={containerW}
          height={containerH}
          panelTransforms={panelTransforms}
        />
      )}
      {containerW > 0 && containerH > 0 && (
        <ManualEdgeOverlay
          manualEdges={manualEdges}
          nodes={workspaceNodes}
          groups={groups}
          panelNodes={panelNodes}
          phantomsBySpace={phantomsBySpace}
          width={containerW}
          height={containerH}
          panelTransforms={panelTransforms}
        />
      )}
      <div className="absolute right-2 top-2 z-30" onClick={(e) => e.stopPropagation()}>
        <ProjectionSettings />
      </div>
      {(hoveredWorkspaceNodeId !== null || hoverFocusNodeId !== null) && (
        <div className="pointer-events-none absolute bottom-8 left-1/2 z-30 -translate-x-1/2">
          <RelationLegend
            hasStructure={projectedEdges.some((e) => e.family === "structure")}
            corpusRelations={drawnCorpusRelations}
            hasAuthored={manualEdges.length > 0}
            hasStance={focusedStanceRelations.length > 0}
            hasPlacement={
              hoveredWorkspaceNodeId !== null && !groundedPhantoms.has(hoveredWorkspaceNodeId)
            }
          />
        </div>
      )}
      {lens && (
        <div
          className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 py-1 pl-2.5 pr-1 shadow-sm"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          <span className="max-w-[220px] truncate text-[10px] font-medium text-foreground/80">
            {lens.label}
          </span>
          <span className="text-[9px] tabular-nums text-muted-foreground/70">
            {Object.keys(lens.stanceByArgument).length} arguments
          </span>
          <button
            onClick={() => setLens(null)}
            className="rounded-full p-0.5 text-muted-foreground/60 transition-colors hover:bg-accent hover:text-foreground"
            title="Clear lens"
          >
            <X size={11} />
          </button>
        </div>
      )}
      {themeMenu && (
        <ThemeContextMenu
          label={themeMenu.group.label}
          memberCount={themeMenu.group.members.length}
          onCanvas={themeNodes.some((t) => t.groupId === themeMenu.group.id)}
          x={themeMenu.x}
          y={themeMenu.y}
          onClose={() => setThemeMenu(null)}
          onSelectMembers={() => handleGroupSelect(themeMenu.group)}
          onRename={() => setRenameRequestId(themeMenu.group.id)}
          onAddToWorkspace={() => handleAddThemeToWorkspace(themeMenu.group.id)}
          onAddMembers={() => handleAddThemeMembers(themeMenu.group)}
          onDissolve={() => corpusId && removeGroup(corpusId, themeMenu.group.id)}
        />
      )}
      {contextMenu && (
        <BrushContextMenu
          nodes={contextMenu.nodes}
          x={contextMenu.x}
          y={contextMenu.y}
          groupable={contextMenu.nodes.length >= 2 && spaceForNodes(contextMenu.nodes) !== null}
          onClose={() => setContextMenu(null)}
          onAddToWorkspace={(withContext) => handleAddToWorkspace(contextMenu.nodes, withContext)}
          onCreateGroup={() => handleCreateGroup(contextMenu.nodes)}
          onOpenDetail={
            contextMenu.nodes.length === 1
              ? () => handleOpenDetail(contextMenu.nodes[0])
              : undefined
          }
        />
      )}
    </div>
  );
}
