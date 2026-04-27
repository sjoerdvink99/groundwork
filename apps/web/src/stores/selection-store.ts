import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";

interface SelectionState {
  selectedArgumentIds: Set<string>;
  selectedComponentIds: Set<string>;
  agentHighlightedIds: Set<string>;
  citationHoverComponentId: string | null;
  hoveredDocumentId: string | null;
  hoveredComponentId: string | null;
  hoveredArgumentId: string | null;
  hoveredWorkspaceNodeId: string | null;

  selectArgument: (id: string) => void;
  selectArguments: (ids: string[]) => void;
  setSelectedComponentIds: (ids: string[]) => void;
  clearSelection: () => void;
  setAgentHighlights: (ids: string[]) => void;
  clearAgentHighlights: () => void;
  setCitationHover: (componentId: string | null) => void;
  setHoveredDocument: (id: string | null) => void;
  setHoveredComponent: (id: string | null) => void;
  setHoveredArgument: (id: string | null) => void;
  setHoveredWorkspaceNode: (id: string | null) => void;
}

export const useSelectionStore = create<SelectionState>()(
  subscribeWithSelector(
    immer((set) => ({
      selectedArgumentIds: new Set<string>(),
      selectedComponentIds: new Set<string>(),
      agentHighlightedIds: new Set<string>(),
      citationHoverComponentId: null,
      hoveredDocumentId: null,
      hoveredComponentId: null,
      hoveredArgumentId: null,
      hoveredWorkspaceNodeId: null,

      selectArgument: (id) =>
        set((state) => {
          state.selectedArgumentIds = new Set([id]);
          state.selectedComponentIds = new Set();
        }),

      selectArguments: (ids) =>
        set((state) => {
          state.selectedArgumentIds = new Set(ids);
          state.selectedComponentIds = new Set();
        }),

      setSelectedComponentIds: (ids) =>
        set((state) => {
          state.selectedComponentIds = new Set(ids);
        }),

      clearSelection: () =>
        set((state) => {
          state.selectedArgumentIds = new Set();
          state.selectedComponentIds = new Set();
        }),

      setAgentHighlights: (ids) =>
        set((state) => {
          state.agentHighlightedIds = new Set(ids);
        }),

      clearAgentHighlights: () =>
        set((state) => {
          state.agentHighlightedIds = new Set();
        }),

      setCitationHover: (componentId) =>
        set((state) => {
          state.citationHoverComponentId = componentId;
        }),

      setHoveredDocument: (id) =>
        set((state) => {
          state.hoveredDocumentId = id;
        }),

      setHoveredComponent: (id) =>
        set((state) => {
          state.hoveredComponentId = id;
        }),

      setHoveredArgument: (id) =>
        set((state) => {
          state.hoveredArgumentId = id;
        }),

      setHoveredWorkspaceNode: (id) =>
        set((state) => {
          state.hoveredWorkspaceNodeId = id;
        }),
    })),
  ),
);
