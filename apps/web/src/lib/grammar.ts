import {
  ADMISSIBLE,
  AUTHORABLE_EDGES,
  CORPUS_RELATIONS,
  type EdgeKind,
  type NodeKind,
} from "./grammar.gen";

export * from "./grammar.gen";

const CORPUS_RELATION_SET: ReadonlySet<EdgeKind> = new Set(CORPUS_RELATIONS);

export function isCorpusRelation(relation: EdgeKind): boolean {
  return CORPUS_RELATION_SET.has(relation);
}

export function admissible(relation: EdgeKind, source: NodeKind, target: NodeKind): boolean {
  return ADMISSIBLE[relation].some(([s, t]) => s === source && t === target);
}

export function admissibleRelations(source: NodeKind, target: NodeKind): EdgeKind[] {
  return AUTHORABLE_EDGES.filter((relation) => admissible(relation, source, target));
}

export function inferRelation(source: NodeKind, target: NodeKind): EdgeKind | null {
  return admissibleRelations(source, target)[0] ?? null;
}
