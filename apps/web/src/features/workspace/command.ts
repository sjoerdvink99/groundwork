import type { ToulminComponentNode, ToulminComponentType } from "@/lib/types";
import type { AddableComponent } from "./add";

export const GATHER_LIMIT = 12;

export interface GatherSelection {
  argumentIds: string[];
  kinds: ToulminComponentType[];
  count: number | null;
}

export function gatherLimit(count: number | null): number {
  if (count === null) return GATHER_LIMIT;
  return Math.max(1, Math.min(count, GATHER_LIMIT));
}

export function selectGatherComponents(
  graphNodes: ToulminComponentNode[],
  selection: GatherSelection,
  presentComponentIds: ReadonlySet<string>,
): AddableComponent[] {
  const rank = new Map(selection.argumentIds.map((id, index) => [id, index]));
  const kinds = new Set(selection.kinds);
  return graphNodes
    .filter(
      (node) =>
        rank.has(node.argument_id) &&
        (kinds.size === 0 || kinds.has(node.component_type)) &&
        !presentComponentIds.has(node.id),
    )
    .sort((a, b) => (rank.get(a.argument_id) ?? 0) - (rank.get(b.argument_id) ?? 0))
    .slice(0, gatherLimit(selection.count))
    .map((node) => ({
      componentId: node.id,
      argumentId: node.argument_id,
      componentType: node.component_type,
      text: node.text,
    }));
}

export function gatherOutcome(count: number, kinds: ToulminComponentType[]): string | null {
  if (count === 0) return null;
  const noun = kinds.length === 1 ? kinds[0] : "component";
  const plural = noun === "grounds" ? noun : count === 1 ? noun : `${noun}s`;
  return `+${count} ${plural}`;
}
