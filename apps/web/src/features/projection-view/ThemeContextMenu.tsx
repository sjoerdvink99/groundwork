import { Crosshair, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuHeader,
  ContextMenuItem,
} from "@/components/context-menu";

interface Props {
  label: string;
  memberCount: number;
  onCanvas: boolean;
  x: number;
  y: number;
  onClose: () => void;
  onSelectMembers: () => void;
  onRename: () => void;
  onAddToWorkspace: () => void;
  onAddMembers: () => void;
  onDissolve: () => void;
}

export function ThemeContextMenu({
  label,
  memberCount,
  onCanvas,
  x,
  y,
  onClose,
  onSelectMembers,
  onRename,
  onAddToWorkspace,
  onAddMembers,
  onDissolve,
}: Props) {
  function run(action: () => void) {
    action();
    onClose();
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      <ContextMenuHeader>{label}</ContextMenuHeader>
      <p className="px-3 py-1.5 text-[10px] text-muted-foreground">
        {memberCount} node{memberCount !== 1 ? "s" : ""} in this theme
      </p>
      <ContextMenuGroup>
        <ContextMenuItem icon={<Crosshair size={12} />} onSelect={() => run(onSelectMembers)}>
          Select members
        </ContextMenuItem>
        <ContextMenuItem icon={<Pencil size={12} />} onSelect={() => run(onRename)}>
          Rename theme
        </ContextMenuItem>
      </ContextMenuGroup>
      <ContextMenuGroup>
        <ContextMenuItem
          icon={<Workflow size={12} />}
          disabled={onCanvas}
          onSelect={() => run(onAddToWorkspace)}
        >
          {onCanvas ? "Already on workspace" : "Add theme to workspace"}
        </ContextMenuItem>
        <ContextMenuItem icon={<Plus size={12} />} onSelect={() => run(onAddMembers)}>
          Add members to workspace
        </ContextMenuItem>
      </ContextMenuGroup>
      <ContextMenuGroup>
        <ContextMenuItem icon={<Trash2 size={12} />} destructive onSelect={() => run(onDissolve)}>
          Dissolve theme
        </ContextMenuItem>
      </ContextMenuGroup>
    </ContextMenu>
  );
}
