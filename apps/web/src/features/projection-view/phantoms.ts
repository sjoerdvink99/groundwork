import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BASE, fetchJson } from "@/lib/fetch";
import type {
  LocateNeighbor,
  LocateResponse,
  SubstrateSpace,
  ToulminComponentType,
} from "@/lib/types";
import { authoredLabels } from "@/features/workspace/labels";
import { useWorkspaceStore, type WorkspaceNode } from "@/stores/workspace-store";

export type PhantomKind = "claim" | "evidence" | "backing" | "warrant" | "qualifier" | "rebuttal";

type LocateKind = "claim" | "evidence" | "warrant" | "qualifier" | "rebuttal";

const KIND_BY_COMPONENT_TYPE: Record<ToulminComponentType, PhantomKind> = {
  claim: "claim",
  grounds: "evidence",
  warrant: "warrant",
  backing: "backing",
  qualifier: "qualifier",
  rebuttal: "rebuttal",
};

const LOCATE_KIND: Record<PhantomKind, LocateKind> = {
  claim: "claim",
  evidence: "evidence",
  backing: "evidence",
  warrant: "warrant",
  qualifier: "qualifier",
  rebuttal: "rebuttal",
};

function phantomKind(componentType: ToulminComponentType): PhantomKind {
  return KIND_BY_COMPONENT_TYPE[componentType];
}

export interface PhantomNode {
  id: string;
  space: SubstrateSpace;
  x: number;
  y: number;
  text: string;
  kind: PhantomKind;
  label: string;
  neighbors: LocateNeighbor[];
}

interface LocateItemInput {
  id: string;
  text: string;
  kind: LocateKind;
}

const EMPTY_NODES: WorkspaceNode[] = [];
const MARGIN = 0.05;

function clampCoord(v: number): number {
  return Math.max(MARGIN, Math.min(1 - MARGIN, v));
}

async function locate(corpusId: string, items: LocateItemInput[]): Promise<LocateResponse> {
  return fetchJson<LocateResponse>(`${BASE}/corpora/${corpusId}/substrate/locate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
}

export function usePhantoms(corpusId: string): Map<SubstrateSpace, PhantomNode[]> {
  const nodes = useWorkspaceStore((s) => s.workspaces[corpusId]?.nodes ?? EMPTY_NODES);

  const authored = useMemo(
    () => nodes.filter((n) => n.origin === "authored" && n.text.trim()),
    [nodes],
  );

  const items = useMemo<LocateItemInput[]>(
    () =>
      authored.map((n) => ({
        id: n.id,
        text: n.text,
        kind: LOCATE_KIND[phantomKind(n.componentType)],
      })),
    [authored],
  );

  const { data } = useQuery({
    queryKey: ["substrate-locate", corpusId, items],
    queryFn: () => locate(corpusId, items),
    enabled: items.length > 0,
    staleTime: 10 * 60 * 1000,
    placeholderData: keepPreviousData,
  });

  return useMemo(() => {
    const bySpace = new Map<SubstrateSpace, PhantomNode[]>();
    if (!data || authored.length === 0) return bySpace;
    const labels = authoredLabels(nodes);
    const nodeById = new Map(authored.map((n) => [n.id, n]));
    for (const placement of data.placements) {
      const node = nodeById.get(placement.id);
      if (!node) continue;
      const phantom: PhantomNode = {
        id: placement.id,
        space: placement.space,
        x: clampCoord(placement.x),
        y: clampCoord(placement.y),
        text: node.text,
        kind: phantomKind(node.componentType),
        label: labels.get(node.id) ?? "•",
        neighbors: placement.neighbors,
      };
      const list = bySpace.get(placement.space);
      if (list) list.push(phantom);
      else bySpace.set(placement.space, [phantom]);
    }
    return bySpace;
  }, [data, authored, nodes]);
}
