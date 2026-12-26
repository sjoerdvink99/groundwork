import { useCallback, useMemo } from "react";
import { useReactFlow } from "@xyflow/react";
import type { ToulminComponentNode, ToulminGraphData } from "@/lib/types";
import { useWorkspaceStore, type Workspace } from "@/stores/workspace-store";
import { addComponents } from "./add";
import { argumentNodeId, collapseRemap, foldableNodes, sharedComponentIds } from "./collapse";
import { layoutArgumentContext } from "./layout";
import type { AnimatePositions, PlaceNodes } from "./useNodeAnimation";

const FOCUS = { padding: 0.3, maxZoom: 1, duration: 400 };

export function useArgumentComponents(
  graph: ToulminGraphData | undefined,
): Map<string, ToulminComponentNode[]> {
  return useMemo(() => {
    const map = new Map<string, ToulminComponentNode[]>();
    for (const node of graph?.nodes ?? []) {
      const list = map.get(node.argument_id);
      if (list) list.push(node);
      else map.set(node.argument_id, [node]);
    }
    return map;
  }, [graph]);
}

export function useFoldedNodes(
  { nodes, edges, collapsedArguments }: Workspace,
  graph?: ToulminGraphData,
) {
  const sharedComponents = useMemo(
    () => sharedComponentIds(nodes, graph?.edges ?? [], edges),
    [nodes, graph, edges],
  );
  const foldedNodeRemap = useMemo(
    () => collapseRemap(nodes, collapsedArguments, sharedComponents),
    [nodes, collapsedArguments, sharedComponents],
  );
  return { sharedComponents, foldedNodeRemap };
}

export function useShowStructure(
  corpusId: string,
  argumentComponents: Map<string, ToulminComponentNode[]>,
) {
  const { fitView } = useReactFlow();
  return useCallback(
    (id: string) => {
      const store = useWorkspaceStore.getState();
      const nodes = store.workspaces[corpusId]?.nodes ?? [];
      const pill = nodes.find((n) => n.id === id);
      if (!pill) return;
      const present = new Set(nodes.map((n) => n.componentId));
      const missing = (argumentComponents.get(pill.argumentId) ?? []).filter(
        (c) => !present.has(c.id),
      );
      if (missing.length === 0) return;
      const positions = layoutArgumentContext(
        { x: pill.x, y: pill.y },
        missing.map((c) => ({ componentId: c.id, componentType: c.component_type })),
      );
      const inputs = missing.map((c) => ({
        id: crypto.randomUUID(),
        componentId: c.id,
        argumentId: c.argument_id,
        componentType: c.component_type,
        text: c.text,
        origin: "substrate" as const,
        ...positions.get(c.id),
      }));
      store.addNodes(corpusId, inputs);
      window.setTimeout(
        () => fitView({ nodes: [{ id }, ...inputs.map((input) => ({ id: input.id }))], ...FOCUS }),
        80,
      );
    },
    [corpusId, argumentComponents, fitView],
  );
}

export function useArgumentFolding({
  corpusId,
  graph,
  animate,
  place,
}: {
  corpusId: string;
  graph: ToulminGraphData | undefined;
  animate: AnimatePositions;
  place: PlaceNodes;
}) {
  const { fitView } = useReactFlow();

  const foldable = useCallback(
    (argumentId: string) => {
      const ws = useWorkspaceStore.getState().workspaces[corpusId];
      if (!ws) return [];
      const shared = sharedComponentIds(ws.nodes, graph?.edges ?? [], ws.edges);
      return foldableNodes(ws.nodes, argumentId, shared);
    },
    [corpusId, graph],
  );

  const collapse = useCallback(
    (argumentId: string) => {
      const members = foldable(argumentId);
      if (members.length === 0) return;
      const { x, y } = members.find((m) => m.componentType === "claim") ?? members[0];
      animate(new Map(members.map((m) => [m.id, { x, y }])), 240, () =>
        useWorkspaceStore.getState().collapseArgument(corpusId, argumentId, { x, y }),
      );
    },
    [corpusId, foldable, animate],
  );

  const expand = useCallback(
    (argumentId: string) => {
      const store = useWorkspaceStore.getState();
      const entry = store.workspaces[corpusId]?.collapsedArguments.find(
        (c) => c.argumentId === argumentId,
      );
      if (!entry) return;
      const members = foldable(argumentId);
      const dx = entry.x - entry.originX;
      const dy = entry.y - entry.originY;
      const targets = new Map(members.map((m) => [m.id, { x: m.x + dx, y: m.y + dy }]));
      store.expandArgument(
        corpusId,
        argumentId,
        members.map((m) => m.id),
      );
      window.setTimeout(() => {
        place(new Map(members.map((m) => [m.id, { x: entry.x, y: entry.y }])));
        animate(targets, 320);
        fitView({ nodes: members.map(({ id }) => ({ id })), ...FOCUS });
      }, 30);
    },
    [corpusId, foldable, animate, place, fitView],
  );

  const removeCollapsed = useCallback(
    (argumentId: string) => {
      const store = useWorkspaceStore.getState();
      const ws = store.workspaces[corpusId];
      if (!ws) return;
      const shared = sharedComponentIds(ws.nodes, graph?.edges ?? [], ws.edges);
      const remap = collapseRemap(ws.nodes, ws.collapsedArguments, shared);
      for (const [nodeId, target] of remap) {
        if (target === argumentNodeId(argumentId)) store.removeNode(corpusId, nodeId);
      }
      store.expandArgument(corpusId, argumentId, []);
    },
    [corpusId, graph],
  );

  const addThemeMembers = useCallback(
    (groupId: string) => {
      const group = useWorkspaceStore
        .getState()
        .workspaces[corpusId]?.groups.find((g) => g.id === groupId);
      if (!group || !graph) return;
      const members = new Set(group.componentIds);
      addComponents(
        corpusId,
        graph.nodes
          .filter((n) => members.has(n.id))
          .map((n) => ({
            componentId: n.id,
            argumentId: n.argument_id,
            componentType: n.component_type,
            text: n.text,
          })),
      );
    },
    [corpusId, graph],
  );

  return { collapse, expand, removeCollapsed, addThemeMembers };
}
