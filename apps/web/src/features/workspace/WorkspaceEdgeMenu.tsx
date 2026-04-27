import { Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuGroup,
  ContextMenuHeader,
  ContextMenuItem,
  ContextMenuLabel,
} from "@/components/context-menu";
import type { ToulminEdgeType } from "@/lib/types";
import { RELATION_STYLES } from "./edges";

interface Props {
  x: number;
  y: number;
  relation: ToulminEdgeType;
  relations: ToulminEdgeType[];
  onClose: () => void;
  onSetRelation: (relation: ToulminEdgeType) => void;
  onDelete: () => void;
}

export function WorkspaceEdgeMenu({
  x,
  y,
  relation,
  relations,
  onClose,
  onSetRelation,
  onDelete,
}: Props) {
  function run(action: () => void) {
    action();
    onClose();
  }

  return (
    <ContextMenu x={x} y={y} onClose={onClose}>
      <ContextMenuHeader>Connection</ContextMenuHeader>
      <ContextMenuGroup>
        <ContextMenuLabel>Relation</ContextMenuLabel>
        {relations.map((r) => {
          const style = RELATION_STYLES[r];
          const active = r === relation;
          return (
            <ContextMenuItem
              key={r}
              icon={
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: style.color }}
                />
              }
              onSelect={() => run(() => onSetRelation(r))}
            >
              {active ? `${style.label} ✓` : style.label}
            </ContextMenuItem>
          );
        })}
      </ContextMenuGroup>
      <ContextMenuGroup>
        <ContextMenuItem icon={<Trash2 size={12} />} destructive onSelect={() => run(onDelete)}>
          Delete connection
        </ContextMenuItem>
      </ContextMenuGroup>
    </ContextMenu>
  );
}
