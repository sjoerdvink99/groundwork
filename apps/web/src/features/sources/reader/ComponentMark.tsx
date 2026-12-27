import type { CSSProperties, ReactNode } from "react";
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
  const { colorOf } = useReader();
  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const active = useSelectionStore((s) => components.some((c) => s.selectedComponentIds.has(c.id)));

  function select() {
    selectArguments([...new Set(components.map((c) => c.argument_id))]);
    setSelectedComponentIds(components.map((c) => c.id));
  }

  return (
    <mark
      data-active={active}
      onClick={select}
      className="gw-mark"
      style={{ "--mark": colorOf(components[0]) } as CSSProperties}
      title={describe(components)}
    >
      {children}
    </mark>
  );
}
