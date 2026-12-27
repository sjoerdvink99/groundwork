import { createContext, useContext } from "react";
import type { ReaderComponent, ToulminComponentType } from "@/lib/types";

export interface ReaderContextValue {
  documentId: string;
  components: Map<string, ReaderComponent>;
  hiddenKinds: ReadonlySet<ToulminComponentType>;
  colorOf: (component: ReaderComponent) => string;
  openLabel: (component: ReaderComponent, mark: HTMLElement) => void;
}

export const ReaderContext = createContext<ReaderContextValue | null>(null);

export function useReader(): ReaderContextValue {
  const value = useContext(ReaderContext);
  if (!value) throw new Error("useReader needs a ReaderContext");
  return value;
}

export function useVisibleComponents(ids: string[]): ReaderComponent[] {
  const { components, hiddenKinds } = useReader();
  return ids.flatMap((id) => {
    const component = components.get(id);
    return component && !hiddenKinds.has(component.component_type) ? [component] : [];
  });
}
