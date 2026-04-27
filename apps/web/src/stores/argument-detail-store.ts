import { create } from "zustand";
import type { ToulminComponentType } from "@/lib/types";

interface ArgumentDetailState {
  argumentId: string | null;
  focusedComponentType: ToulminComponentType | null;
  open: (argumentId: string, componentType?: ToulminComponentType | null) => void;
  close: () => void;
}

export const useArgumentDetailStore = create<ArgumentDetailState>()((set) => ({
  argumentId: null,
  focusedComponentType: null,

  open: (argumentId, componentType = null) =>
    set({ argumentId, focusedComponentType: componentType }),

  close: () => set({ argumentId: null, focusedComponentType: null }),
}));
