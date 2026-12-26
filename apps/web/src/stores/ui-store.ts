import { create } from "zustand";
import { persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import type { SubstrateSpace, ToulminComponentType } from "@/lib/types";
import {
  DEFAULT_ENCODING,
  type AttrId,
  type ColorChannel,
  type PanelEncoding,
} from "@/features/projection-view/attributes";

const ALL_COMPONENT_TYPES: ToulminComponentType[] = [
  "claim",
  "grounds",
  "warrant",
  "backing",
  "qualifier",
  "rebuttal",
];

const SUBSTRATE_SPACES: SubstrateSpace[] = ["claims", "evidence", "warrants", "qualifiers"];

export type SelectionScope = "argument" | "one-hop" | "node";

export type ZoomDensity = "detailed" | "standard" | "compact";

function defaultEncodings(): Record<SubstrateSpace, PanelEncoding> {
  return Object.fromEntries(SUBSTRATE_SPACES.map((s) => [s, { ...DEFAULT_ENCODING }])) as Record<
    SubstrateSpace,
    PanelEncoding
  >;
}

export type SidePanel = "sources" | "spaces";

interface PanelLayout {
  width: number;
  collapsed: boolean;
}

const PANEL_LIMITS: Record<SidePanel, { min: number; max: number }> = {
  sources: { min: 220, max: 460 },
  spaces: { min: 380, max: 860 },
};

const SPACES_SHARE = 0.34;

function clampWidth(panel: SidePanel, width: number): number {
  const { min, max } = PANEL_LIMITS[panel];
  return Math.min(Math.max(Math.round(width), min), max);
}

function defaultPanels(): Record<SidePanel, PanelLayout> {
  const viewport = typeof window === "undefined" ? 1440 : window.innerWidth;
  return {
    sources: { width: 260, collapsed: false },
    spaces: { width: clampWidth("spaces", viewport * SPACES_SHARE), collapsed: false },
  };
}

interface UIState {
  panels: Record<SidePanel, PanelLayout>;
  resizePanel: (panel: SidePanel, delta: number) => void;
  setPanelCollapsed: (panel: SidePanel, collapsed: boolean) => void;
  visibleComponents: Record<ToulminComponentType, boolean>;
  selectionScope: SelectionScope;
  showEdges: boolean;
  showCorpusRelations: boolean;
  showNodeTooltip: boolean;
  showThemeGist: boolean;
  zoomDensity: ZoomDensity;
  panelEncodings: Record<SubstrateSpace, PanelEncoding>;
  toggleComponent: (type: ToulminComponentType) => void;
  setSelectionScope: (scope: SelectionScope) => void;
  setShowEdges: (show: boolean) => void;
  setShowCorpusRelations: (show: boolean) => void;
  setShowNodeTooltip: (show: boolean) => void;
  setShowThemeGist: (show: boolean) => void;
  setZoomDensity: (density: ZoomDensity) => void;
  setPanelAxis: (space: SubstrateSpace, axis: "x" | "y", attr: AttrId) => void;
  setPanelColor: (space: SubstrateSpace, color: ColorChannel) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    immer((set) => ({
      panels: defaultPanels(),

      resizePanel: (panel, delta) =>
        set((state) => {
          const layout = state.panels[panel];
          layout.width = clampWidth(panel, layout.width + delta);
        }),

      setPanelCollapsed: (panel, collapsed) =>
        set((state) => {
          state.panels[panel].collapsed = collapsed;
        }),

      visibleComponents: Object.fromEntries(ALL_COMPONENT_TYPES.map((t) => [t, true])) as Record<
        ToulminComponentType,
        boolean
      >,
      selectionScope: "argument",
      showEdges: true,
      showCorpusRelations: true,
      showNodeTooltip: true,
      showThemeGist: true,
      zoomDensity: "standard",
      panelEncodings: defaultEncodings(),

      toggleComponent: (type) =>
        set((state) => {
          state.visibleComponents[type] = !state.visibleComponents[type];
        }),

      setSelectionScope: (scope) =>
        set((state) => {
          state.selectionScope = scope;
        }),

      setShowEdges: (show) =>
        set((state) => {
          state.showEdges = show;
        }),

      setShowCorpusRelations: (show) =>
        set((state) => {
          state.showCorpusRelations = show;
        }),

      setShowNodeTooltip: (show) =>
        set((state) => {
          state.showNodeTooltip = show;
        }),

      setShowThemeGist: (show) =>
        set((state) => {
          state.showThemeGist = show;
        }),

      setZoomDensity: (density) =>
        set((state) => {
          state.zoomDensity = density;
        }),

      setPanelAxis: (space, axis, attr) =>
        set((state) => {
          state.panelEncodings[space][axis] = attr;
        }),

      setPanelColor: (space, color) =>
        set((state) => {
          state.panelEncodings[space].color = color;
        }),
    })),
    {
      name: "groundwork-ui",
      partialize: (s) => ({
        panels: s.panels,
        visibleComponents: s.visibleComponents,
        selectionScope: s.selectionScope,
        showEdges: s.showEdges,
        showCorpusRelations: s.showCorpusRelations,
        showNodeTooltip: s.showNodeTooltip,
        showThemeGist: s.showThemeGist,
        zoomDensity: s.zoomDensity,
        panelEncodings: s.panelEncodings,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<UIState>;
        return {
          ...current,
          ...p,
          panelEncodings: { ...current.panelEncodings, ...(p.panelEncodings ?? {}) },
        };
      },
    },
  ),
);
