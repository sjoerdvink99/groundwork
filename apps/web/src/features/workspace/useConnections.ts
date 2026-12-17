import { useCallback, useMemo, useState } from "react";
import { useReactFlow, type Connection, type OnConnectEnd } from "@xyflow/react";
import { admissibleRelations, inferRelation, type NodeKind } from "@/lib/grammar";
import type { ToulminGraphData } from "@/lib/types";
import {
  groupIdFromNode,
  useWorkspaceStore,
  type ManualEdge,
  type WorkspaceNode,
} from "@/stores/workspace-store";
import { addComponentAt } from "./add";
import { argumentIdFromNode } from "./collapse";
import {
  dropAuthorOptions,
  dropCorpusOptions,
  type DropAuthorOption,
  type DropCorpusOption,
} from "./edge-drop";
import type { WorkspaceFlowEdge } from "./edges";

export function useConnections(
  corpusId: string,
  storeNodes: WorkspaceNode[],
  manualEdges: ManualEdge[],
  graph: ToulminGraphData | undefined,
) {
  const addAuthored = useWorkspaceStore((s) => s.addAuthored);
  const connectNodes = useWorkspaceStore((s) => s.connectNodes);
  const { screenToFlowPosition } = useReactFlow();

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

  return {
    resolveCanvasId,
    onConnect,
    onConnectEnd,
    isValidConnection,
    onEdgeContextMenu,
    dropMenu: dropMenu && dropMenuState ? { ...dropMenu, ...dropMenuState } : null,
    closeDropMenu: () => setDropMenu(null),
    handleDropAuthor,
    handleDropMaterialize,
    edgeMenu: edgeMenu && edgeMenuState ? { ...edgeMenu, ...edgeMenuState } : null,
    closeEdgeMenu: () => setEdgeMenu(null),
  };
}
