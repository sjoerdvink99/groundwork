import { memo } from "react";
import { Plus } from "lucide-react";
import { addComponents } from "@/features/workspace/add";
import type { ReaderElement } from "@/lib/types";
import { useSelectionStore } from "@/stores/selection-store";
import { useVisibleComponents } from "./context";
import { ElementView } from "./ElementView";

interface Props {
  corpusId: string;
  element: ReaderElement;
  componentIds: string[];
  startsPage: boolean;
}

export const ReaderBlock = memo(function ReaderBlock({
  corpusId,
  element,
  componentIds,
  startsPage,
}: Props) {
  const components = useVisibleComponents(componentIds);
  const active = useSelectionStore((s) =>
    components.some((c) => s.selectedArgumentIds.has(c.argument_id)),
  );

  function addToWorkspace() {
    addComponents(
      corpusId,
      components.map((c) => ({
        componentId: c.id,
        argumentId: c.argument_id,
        componentType: c.component_type,
        text: c.text,
      })),
    );
  }

  return (
    <div className="gw-reader-block group" data-active={active}>
      {startsPage && (
        <span
          className="absolute -left-14 top-1 w-9 select-none text-right text-[10px] tabular-nums text-muted-foreground/60"
          aria-label={`Page ${element.page}`}
        >
          {element.page}
        </span>
      )}
      <ElementView element={element} />
      {components.length > 0 && (
        <button
          type="button"
          onClick={addToWorkspace}
          aria-label="Add these components to the workspace"
          title="Add these components to the workspace"
          className="absolute -right-9 top-0.5 flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Plus size={13} />
        </button>
      )}
    </div>
  );
});
