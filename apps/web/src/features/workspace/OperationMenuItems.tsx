import {
  Activity,
  AlignLeft,
  ArrowLeftRight,
  ListPlus,
  MessagesSquare,
  Radar,
  Route,
  Scale,
  Search,
  SearchX,
  ShieldAlert,
  Sparkles,
  Swords,
} from "lucide-react";
import { ContextMenuGroup, ContextMenuItem } from "@/components/context-menu";
import type { OperationDef, OperationType } from "@/lib/operations";

const OPERATION_ICONS: Record<OperationType, typeof AlignLeft> = {
  summarize: AlignLeft,
  trace: Route,
  compare: ArrowLeftRight,
  gap: SearchX,
  stability: Activity,
  weakness: ShieldAlert,
  rebuttal: Swords,
  complete: ListPlus,
  claim: Sparkles,
  evidence: Search,
  weigh: Scale,
  impact: Radar,
  inquire: MessagesSquare,
};

export function OperationMenuItems({
  operations,
  onRun,
}: {
  operations: readonly OperationDef[];
  onRun: (op: OperationDef) => void;
}) {
  if (operations.length === 0) return null;

  return (
    <ContextMenuGroup>
      {operations.map((op) => {
        const Icon = OPERATION_ICONS[op.type];
        return (
          <ContextMenuItem key={op.type} icon={<Icon size={12} />} onSelect={() => onRun(op)}>
            {op.label}
          </ContextMenuItem>
        );
      })}
    </ContextMenuGroup>
  );
}
