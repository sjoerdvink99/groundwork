import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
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
} from "@xyflow/react";
import { useArgumentGraph } from "@/features/argument-graph/api";
import { useCorpus } from "@/features/corpus/api";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { useWorkspace } from "@/stores/use-workspace";
import { themeNodeId, useWorkspaceStore } from "@/stores/workspace-store";
import { ArgumentNode } from "./ArgumentNode";
import { AuthoredPill } from "./AuthoredPill";
import { BalanceOverlay } from "./balance/BalanceOverlay";
import { useBalanceMode } from "./balance/useBalanceMode";
import { canvasActions } from "./canvas-actions";
import type { CanvasNode } from "./canvas-node";
import { CanvasControls } from "./CanvasControls";
import { ClaimBar } from "./ClaimBar";
import { ClaimPill } from "./ClaimPill";
import { CommandBar } from "./CommandBar";
import { EdgeDropMenu } from "./EdgeDropMenu";
import { EdgeLabelVisibilityContext, useVisibleEdgeLabels } from "./edge-label-layout";
import { buildWorkspaceEdges, remapCollapsedEdges, type WorkspaceFlowEdge } from "./edges";
import { EmptyCanvas } from "./EmptyCanvas";
import { NotePill } from "./NotePill";
import { computeRelayout } from "./relayout";
import { ResultNode } from "./ResultNode";
import { ThemePill } from "./ThemePill";
import { ToulminPill } from "./ToulminPill";
import {
  useArgumentComponents,
  useArgumentFolding,
  useFoldedNodes,
  useShowStructure,
} from "./useArgumentFolding";
import { useCanvasNodes } from "./useCanvasNodes";
import { useCanvasSelection } from "./useCanvasSelection";
import { useCanvasShortcuts } from "./useCanvasShortcuts";
import { useChainSync } from "./useChainSync";
import { useConnections } from "./useConnections";
import { useNodeAnimation } from "./useNodeAnimation";
import { useNodeMenus } from "./useNodeMenus";
import { useOperationRunner } from "./useOperationRunner";
import { WorkspaceEdge } from "./WorkspaceEdge";
import { WorkspaceEdgeMenu } from "./WorkspaceEdgeMenu";
import { SelectionContextMenu, WorkspaceNodeContextMenu } from "./WorkspaceNodeContextMenu";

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

const NOMINAL_NODE_SIZE: Record<CanvasNode["type"] & string, { width: number; height: number }> = {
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
  const workspace = useWorkspace(corpusId);
  const { nodes: storeNodes, results, edges: manualEdges, themeNodes } = workspace;
  const setAssessment = useWorkspaceStore((s) => s.setAssessment);
  const setEdgeRelation = useWorkspaceStore((s) => s.setEdgeRelation);
  const removeEdge = useWorkspaceStore((s) => s.removeEdge);
  const openDetail = useArgumentDetailStore((s) => s.open);

  const { data: graph } = useArgumentGraph(corpusId);
  const { data: corpus } = useCorpus(corpusId);
  const { fitView } = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);

  useChainSync(corpusId);

  const actions = useMemo(() => canvasActions(corpusId), [corpusId]);
  const argumentComponents = useArgumentComponents(graph);
  const { sharedComponents, foldedNodeRemap } = useFoldedNodes(workspace, graph);
  const showStructure = useShowStructure(corpusId, argumentComponents);

  const expandRef = useRef<(argumentId: string) => void>(() => {});
  const expandArgument = useCallback((argumentId: string) => expandRef.current(argumentId), []);

  const { nodes, setNodes, claimStats } = useCanvasNodes(
    corpusId,
    workspace,
    argumentComponents,
    foldedNodeRemap,
    { actions, showStructure, expandArgument },
  );
  const { animate, place } = useNodeAnimation(setNodes);
  const folding = useArgumentFolding({ corpusId, graph, animate, place });
  useLayoutEffect(() => {
    expandRef.current = folding.expand;
  }, [folding.expand]);

  const { selected, selectedArgumentIds, onSelectionChange, showLens } = useCanvasSelection(
    nodes,
    results,
  );
  const connections = useConnections(corpusId, storeNodes, manualEdges, graph);
  const { dropMenu, edgeMenu } = connections;
  const menus = useNodeMenus({
    workspace,
    selected,
    sharedComponents,
    argumentComponents,
    resolveCanvasId: connections.resolveCanvasId,
  });
  const { nodeMenu, selectionMenu } = menus;
  const balance = useBalanceMode(corpusId, nodes, storeNodes, claimStats);
  const { balanceDockZones } = balance;

  const runOperation = useOperationRunner({
    corpusId,
    graph,
    useCase: corpus?.context?.use_case ?? "science",
    results,
    selectedArgumentIds,
    onStanceResult: showLens,
  });

  const { removeCollapsed } = folding;
  const removeSelection = useCallback(() => {
    for (const node of selected) {
      if (node.type === "resultNode") actions.removeResult(node.id);
      else if (node.type === "themeNode") actions.removeThemeNode(node.data.groupId);
      else if (node.type === "argumentNode") removeCollapsed(node.data.argumentId);
      else actions.removeNode(node.id);
    }
  }, [selected, actions, removeCollapsed]);
  useCanvasShortcuts(corpusId, removeSelection);

  const onNodesChange = useCallback(
    (changes: NodeChange<CanvasNode>[]) => {
      setNodes((current) => applyNodeChanges(changes, current));
      for (const change of changes) {
        if (change.type === "position" && change.position && !change.dragging) {
          actions.persistPosition(change.id, change.position);
        }
      }
    },
    [setNodes, actions],
  );

  const onNodeDoubleClick = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (node.type === "toulminPill") openDetail(node.data.argumentId, node.data.componentType);
      else if (node.type === "argumentNode") expandArgument(node.data.argumentId);
    },
    [openDetail, expandArgument],
  );

  const edges = useMemo(
    () =>
      remapCollapsedEdges(
        buildWorkspaceEdges(
          graph?.edges ?? [],
          storeNodes,
          results,
          manualEdges,
          themeNodes.map((t) => themeNodeId(t.groupId)),
        ),
        foldedNodeRemap,
      ),
    [graph, storeNodes, results, manualEdges, themeNodes, foldedNodeRemap],
  );

  const tidyLayout = useCallback(() => {
    const layout = computeRelayout(
      nodes.map((n) => {
        const nominal = NOMINAL_NODE_SIZE[n.type];
        return {
          id: n.id,
          width: Math.max(n.measured?.width ?? 0, nominal.width),
          height: Math.max(n.measured?.height ?? 0, nominal.height),
        };
      }),
      edges.map((e) => ({ source: e.source, target: e.target })),
    );
    if (layout.size === 0) return;
    animate(layout, 450, () => {
      for (const [id, position] of layout) actions.persistPosition(id, position);
    });
    window.setTimeout(() => fitView({ padding: 0.25, maxZoom: 1, duration: 500 }), 470);
  }, [nodes, edges, animate, actions, fitView]);

  const displayNodes = useMemo(() => {
    if (balanceDockZones.size === 0) return nodes;
    return nodes.map((n) => {
      const zone = n.type === "toulminPill" ? balanceDockZones.get(n.id) : undefined;
      return zone ? ({ ...n, data: { ...n.data, balanceDock: zone } } as CanvasNode) : n;
    });
  }, [nodes, balanceDockZones]);

  const displayEdges = useMemo(() => {
    if (balanceDockZones.size === 0) return edges;
    return edges.filter((e) => !balanceDockZones.has(e.source) && !balanceDockZones.has(e.target));
  }, [edges, balanceDockZones]);

  const visibleLabels = useVisibleEdgeLabels(displayEdges);
  const isEmpty = storeNodes.length === 0 && results.length === 0 && themeNodes.length === 0;

  return (
    <div ref={wrapperRef} className="relative h-full min-h-0 w-full">
      <EdgeLabelVisibilityContext.Provider value={visibleLabels}>
        <ReactFlow<CanvasNode, WorkspaceFlowEdge>
          className="gw-canvas"
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStart={balance.onNodeDragStart}
          onNodeDrag={balance.onNodeDrag}
          onNodeDragStop={balance.onNodeDragStop}
          onNodeDoubleClick={onNodeDoubleClick}
          onNodeContextMenu={menus.onNodeContextMenu}
          onSelectionContextMenu={menus.onSelectionContextMenu}
          onEdgeContextMenu={connections.onEdgeContextMenu}
          onConnect={connections.onConnect}
          onConnectEnd={connections.onConnectEnd}
          isValidConnection={connections.isValidConnection}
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
          {balance.balanceMode && <BalanceOverlay {...balance.balanceOverlay} />}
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
              onRelayout={tidyLayout}
              balanceMode={balance.balanceMode}
              onToggleBalance={balance.toggleBalance}
              wrapperRef={wrapperRef}
            />
          </Panel>
        </ReactFlow>
      </EdgeLabelVisibilityContext.Provider>

      {isEmpty && <EmptyCanvas corpusId={corpusId} />}

      {nodeMenu && (
        <WorkspaceNodeContextMenu
          {...nodeMenu}
          actions={actions}
          onClose={menus.closeNodeMenu}
          onRemoveSelection={removeSelection}
          onOpenDetail={openDetail}
          onShowStructure={showStructure}
          onCollapse={folding.collapse}
          onExpand={folding.expand}
          onRemoveCollapsed={removeCollapsed}
          onAddThemeMembers={folding.addThemeMembers}
          onRunOperation={(request) => void runOperation(request)}
          onSetAssessment={(componentId, assessment) =>
            setAssessment(corpusId, componentId, assessment)
          }
        />
      )}

      {selectionMenu && (
        <SelectionContextMenu
          x={selectionMenu.x}
          y={selectionMenu.y}
          count={selected.length}
          onClose={menus.closeSelectionMenu}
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
          onAuthor={connections.handleDropAuthor}
          onMaterialize={connections.handleDropMaterialize}
          onClose={connections.closeDropMenu}
        />
      )}

      {edgeMenu && (
        <WorkspaceEdgeMenu
          x={edgeMenu.x}
          y={edgeMenu.y}
          relation={edgeMenu.relation}
          relations={edgeMenu.relations}
          onClose={connections.closeEdgeMenu}
          onSetRelation={(relation) => setEdgeRelation(corpusId, edgeMenu.id, relation)}
          onDelete={() => removeEdge(corpusId, edgeMenu.id)}
        />
      )}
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
