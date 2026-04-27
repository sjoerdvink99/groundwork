import { inferRelation, type NodeKind } from "@/lib/grammar";
import type { ToulminComponentEdge, ToulminComponentNode, ToulminEdgeType } from "@/lib/types";
import { AUTHORED_KIND_DEFS, type AuthoredKindDef } from "./authored-kinds";

export interface DropAuthorOption {
  def: AuthoredKindDef;
  relation: ToulminEdgeType;
  incoming: boolean;
}

export function dropAuthorOptions(
  sourceKind: NodeKind,
  preferOutgoing: boolean,
): DropAuthorOption[] {
  const options: DropAuthorOption[] = [];
  for (const def of AUTHORED_KIND_DEFS) {
    const outgoing = inferRelation(sourceKind, def.kind);
    const incoming = inferRelation(def.kind, sourceKind);
    const picks: DropAuthorOption[] = [];
    if (outgoing) picks.push({ def, relation: outgoing, incoming: false });
    if (incoming) picks.push({ def, relation: incoming, incoming: true });
    if (!preferOutgoing) picks.reverse();
    if (picks.length > 0) options.push(picks[0]);
  }
  return options;
}

export interface DropCorpusOption {
  component: ToulminComponentNode;
  relation: ToulminEdgeType;
  incoming: boolean;
  sameArgument: boolean;
}

const KIND_RANK = new Map(AUTHORED_KIND_DEFS.map((def, index) => [def.kind, index]));

export function dropCorpusOptions(
  sourceComponentId: string,
  graphNodes: ToulminComponentNode[],
  graphEdges: ToulminComponentEdge[],
  presentComponentIds: ReadonlySet<string>,
): DropCorpusOption[] {
  const byId = new Map(graphNodes.map((node) => [node.id, node]));
  const source = byId.get(sourceComponentId);
  if (!source) return [];

  const options = new Map<string, DropCorpusOption>();
  for (const edge of graphEdges) {
    const incoming = edge.target_id === sourceComponentId;
    const neighborId = incoming ? edge.source_id : edge.target_id;
    if (!incoming && edge.source_id !== sourceComponentId) continue;
    if (neighborId === sourceComponentId) continue;
    if (presentComponentIds.has(neighborId) || options.has(neighborId)) continue;
    const component = byId.get(neighborId);
    if (!component) continue;
    options.set(neighborId, {
      component,
      relation: edge.edge_type,
      incoming,
      sameArgument: component.argument_id === source.argument_id,
    });
  }

  return [...options.values()].sort(
    (a, b) =>
      Number(b.sameArgument) - Number(a.sameArgument) ||
      (KIND_RANK.get(a.component.component_type) ?? 0) -
        (KIND_RANK.get(b.component.component_type) ?? 0) ||
      a.component.text.localeCompare(b.component.text),
  );
}
