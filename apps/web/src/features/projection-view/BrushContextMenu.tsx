import { Eye, Group, Plus, Workflow } from "lucide-react";
import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuHeader,
  ContextMenuItem,
} from "@/components/context-menu";
import type { ToulminComponentType } from "@/lib/types";
import type { ProjectedNode } from "./types";

interface Props {
  nodes: ProjectedNode[];
  x: number;
  y: number;
  groupable: boolean;
  onClose: () => void;
  onAddToWorkspace: (withContext: boolean) => void;
  onCreateGroup: () => void;
  onOpenDetail?: () => void;
}

function typeSummary(nodes: ProjectedNode[]): string {
  const counts = nodes.reduce<Partial<Record<ToulminComponentType, number>>>((acc, n) => {
    acc[n.componentType] = (acc[n.componentType] ?? 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([t, c]) => `${c} ${t}${(c ?? 0) > 1 ? "s" : ""}`)
    .join(", ");
}

export function BrushContextMenu({
  nodes,
  x,
  y,
  groupable,
  onClose,
  onAddToWorkspace,
  onCreateGroup,
  onOpenDetail,
}: Props) {
  function handleAdd(withContext: boolean) {
    onAddToWorkspace(withContext);
    onClose();
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      <ContextMenuHeader>
        {nodes.length} node{nodes.length !== 1 ? "s" : ""} selected
      </ContextMenuHeader>
      <p className="px-3 py-1.5 text-[10px] text-muted-foreground">{typeSummary(nodes)}</p>
      {onOpenDetail && (
        <ContextMenuGroup>
          <ContextMenuItem
            icon={<Eye size={12} />}
            onSelect={() => {
              onOpenDetail();
              onClose();
            }}
          >
            Open detail
          </ContextMenuItem>
        </ContextMenuGroup>
      )}
      {groupable && (
        <ContextMenuGroup>
          <ContextMenuItem
            icon={<Group size={12} />}
            onSelect={() => {
              onCreateGroup();
              onClose();
            }}
          >
            Group as theme
          </ContextMenuItem>
        </ContextMenuGroup>
      )}
      <ContextMenuGroup>
        <ContextMenuItem icon={<Plus size={12} />} onSelect={() => handleAdd(false)}>
          Add to workspace
        </ContextMenuItem>
        <ContextMenuItem icon={<Workflow size={12} />} onSelect={() => handleAdd(true)}>
          Add with context
        </ContextMenuItem>
      </ContextMenuGroup>
    </ContextMenu>
  );
}
