import type { CSSProperties, MouseEvent, ReactNode } from "react";
import type { ReaderComponent } from "@/lib/types";
import { useSelectionStore } from "@/stores/selection-store";
import { useReader } from "./context";

function describe(components: ReaderComponent[]): string {
  return components.map((c) => `${c.component_type}: ${c.text}`).join("\n\n");
}

interface Props {
  components: ReaderComponent[];
  children: ReactNode;
}

export function ComponentMark({ components, children }: Props) {
  const { colorOf, openLabel } = useReader();
  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const active = useSelectionStore((s) => components.some((c) => s.selectedComponentIds.has(c.id)));

  const annotated = components.find((c) => c.origin === "annotated");

  function select(event: MouseEvent<HTMLElement>) {
    if (!window.getSelection()?.isCollapsed) return;
    selectArguments([...new Set(components.map((c) => c.argument_id))]);
    setSelectedComponentIds(components.map((c) => c.id));
    if (annotated) openLabel(annotated, event.currentTarget);
  }

  return (
    <mark
      data-active={active}
      data-origin={annotated ? "annotated" : "extracted"}
      onClick={select}
      className="gw-mark"
      style={{ "--mark": colorOf(components[0]) } as CSSProperties}
      title={describe(components)}
    >
      {children}
    </mark>
  );
}
