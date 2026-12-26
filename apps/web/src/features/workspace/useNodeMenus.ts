import { useCallback, useMemo, useState } from "react";
import { OPERATIONS, type OperationDef } from "@/lib/operations";
import type { ToulminComponentNode, ToulminComponentType } from "@/lib/types";
import type { Workspace } from "@/stores/workspace-store";
import type { CanvasNode } from "./canvas-node";
import { argumentNodeId, foldableNodes } from "./collapse";

export interface OperationTarget {
  pillIds: string[];
  argumentIds: string[];
  componentIds: string[];
  operations: OperationDef[];
}

interface NodeMenu {
  node: CanvasNode;
  x: number;
  y: number;
}

interface Options {
  workspace: Workspace;
  selected: CanvasNode[];
  sharedComponents: Set<string>;
  argumentComponents: Map<string, ToulminComponentNode[]>;
  resolveCanvasId: (nodeId: string) => string;
}

function relevantOperations(
  argumentCount: number,
  kinds: Set<ToulminComponentType>,
  traceable: boolean,
): OperationDef[] {
  return OPERATIONS.filter(
    (op) =>
      argumentCount >= op.minArguments &&
      (op.relevantFor.length === 0 || op.relevantFor.some((kind) => kinds.has(kind))) &&
      (op.type !== "trace" || traceable),
  );
}

export function useNodeMenus({
  workspace,
  selected,
  sharedComponents,
  argumentComponents,
  resolveCanvasId,
}: Options) {
  const [nodeMenu, setNodeMenu] = useState<NodeMenu | null>(null);
  const [selectionMenu, setSelectionMenu] = useState<{ x: number; y: number } | null>(null);

  const uniform = selected.length > 0 && selected.every((n) => n.type === selected[0].type);

  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: CanvasNode) => {
      event.preventDefault();
      const at = { x: event.clientX, y: event.clientY };
      const mixed = selected.length > 1 && !uniform && selected.some((n) => n.id === node.id);
      if (mixed) setSelectionMenu(at);
      else setNodeMenu({ node, ...at });
    },
    [selected, uniform],
  );

  const onSelectionContextMenu = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      const at = { x: event.clientX, y: event.clientY };
      if (uniform) setNodeMenu({ node: selected[0], ...at });
      else setSelectionMenu(at);
    },
    [selected, uniform],
  );

  const targets = useMemo(() => {
    if (!nodeMenu) return [];
    const inSelection = uniform && selected.some((n) => n.id === nodeMenu.node.id);
    return inSelection ? selected : [nodeMenu.node];
  }, [nodeMenu, selected, uniform]);

  const operationTarget = useMemo<OperationTarget | null>(() => {
    const collapsed = targets.filter((n) => n.type === "argumentNode");
    if (collapsed.length > 0) {
      const argumentIds = [...new Set(collapsed.map((n) => n.data.argumentId))];
      const kinds = new Set(
        argumentIds.flatMap((id) =>
          (argumentComponents.get(id) ?? []).map((c) => c.component_type),
        ),
      );
      return {
        pillIds: argumentIds.map((id) => resolveCanvasId(argumentNodeId(id))),
        argumentIds,
        componentIds: [],
        operations: relevantOperations(argumentIds.length, kinds, true),
      };
    }
    const pills = targets.filter((n) => n.type === "toulminPill");
    if (pills.length === 0) return null;
    const argumentIds = [...new Set(pills.map((p) => p.data.argumentId))];
    return {
      pillIds: pills.map((p) => p.id),
      argumentIds,
      componentIds: pills.map((p) => p.data.componentId),
      operations: relevantOperations(
        argumentIds.length,
        new Set(pills.map((p) => p.data.componentType)),
        pills.some((p) => p.data.expandable > 0),
      ),
    };
  }, [targets, argumentComponents, resolveCanvasId]);

  const collapsibleCount = useMemo(() => {
    const [target, ...others] = targets;
    if (target?.type !== "toulminPill" || others.length > 0) return 0;
    const { argumentId } = target.data;
    if (workspace.collapsedArguments.some((c) => c.argumentId === argumentId)) return 0;
    return foldableNodes(workspace.nodes, argumentId, sharedComponents).length;
  }, [targets, workspace, sharedComponents]);

  return {
    nodeMenu: nodeMenu && { ...nodeMenu, count: targets.length, operationTarget, collapsibleCount },
    selectionMenu,
    closeNodeMenu: () => setNodeMenu(null),
    closeSelectionMenu: () => setSelectionMenu(null),
    onNodeContextMenu,
    onSelectionContextMenu,
  };
}
