import { useEffect, useMemo } from "react";
import { useSelectionStore } from "@/stores/selection-store";

interface HoverProps {
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

export function useArgumentHover(argumentId: string | null): HoverProps {
  const setHoveredArgument = useSelectionStore((s) => s.setHoveredArgument);
  useEffect(() => {
    if (!argumentId) return;
    return () => {
      const store = useSelectionStore.getState();
      if (store.hoveredArgumentId === argumentId) store.setHoveredArgument(null);
    };
  }, [argumentId]);
  return useMemo(
    () => ({
      onMouseEnter: () => {
        if (argumentId) setHoveredArgument(argumentId);
      },
      onMouseLeave: () => setHoveredArgument(null),
    }),
    [argumentId, setHoveredArgument],
  );
}

export function useComponentHover(componentId: string | null): HoverProps {
  const setHoveredComponent = useSelectionStore((s) => s.setHoveredComponent);
  useEffect(() => {
    if (!componentId) return;
    return () => {
      const store = useSelectionStore.getState();
      if (store.hoveredComponentId === componentId) store.setHoveredComponent(null);
    };
  }, [componentId]);
  return useMemo(
    () => ({
      onMouseEnter: () => {
        if (componentId) setHoveredComponent(componentId);
      },
      onMouseLeave: () => setHoveredComponent(null),
    }),
    [componentId, setHoveredComponent],
  );
}

export function useCitationHover(
  componentId: string | null,
  argumentId: string | null,
): HoverProps {
  const setCitationHover = useSelectionStore((s) => s.setCitationHover);
  const setHoveredArgument = useSelectionStore((s) => s.setHoveredArgument);
  useEffect(
    () => () => {
      const store = useSelectionStore.getState();
      if (componentId && store.citationHoverComponentId === componentId)
        store.setCitationHover(null);
      if (argumentId && store.hoveredArgumentId === argumentId) store.setHoveredArgument(null);
    },
    [componentId, argumentId],
  );
  return useMemo(
    () => ({
      onMouseEnter: () => {
        if (componentId) setCitationHover(componentId);
        else if (argumentId) setHoveredArgument(argumentId);
      },
      onMouseLeave: () => {
        setCitationHover(null);
        setHoveredArgument(null);
      },
    }),
    [componentId, argumentId, setCitationHover, setHoveredArgument],
  );
}

export function useWorkspaceNodeHover(nodeId: string): HoverProps {
  const setHoveredWorkspaceNode = useSelectionStore((s) => s.setHoveredWorkspaceNode);
  useEffect(
    () => () => {
      const store = useSelectionStore.getState();
      if (store.hoveredWorkspaceNodeId === nodeId) store.setHoveredWorkspaceNode(null);
    },
    [nodeId],
  );
  return useMemo(
    () => ({
      onMouseEnter: () => setHoveredWorkspaceNode(nodeId),
      onMouseLeave: () => setHoveredWorkspaceNode(null),
    }),
    [nodeId, setHoveredWorkspaceNode],
  );
}
