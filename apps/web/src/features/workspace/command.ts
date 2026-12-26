import type { ToulminComponentNode, ToulminComponentType } from "@/lib/types";
import type { AddableComponent } from "./add";

export const GATHER_LIMIT = 12;

export function gatherLimit(count: number | null): number {
  if (count === null) return GATHER_LIMIT;
  return Math.max(1, Math.min(count, GATHER_LIMIT));
}

export function selectGatherComponents(
  graphNodes: ToulminComponentNode[],
  rankedIds: string[],
  count: number | null,
  presentIds: ReadonlySet<string>,
): AddableComponent[] {
  const byId = new Map(graphNodes.map((node) => [node.id, node]));
  return rankedIds
    .filter((id) => !presentIds.has(id))
    .flatMap((id) => byId.get(id) ?? [])
    .slice(0, gatherLimit(count))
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
