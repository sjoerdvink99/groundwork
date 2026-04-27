import type { ToulminComponentType } from "@/lib/types";
import type { ProjectedNode } from "./types";

export interface FacetRow {
  key: string;
  label: string;
  count: number;
  type: ToulminComponentType;
}

export interface Composition {
  rows: FacetRow[];
  documentCount: number;
  total: number;
}

export interface PanelFilter {
  key: string;
  label: string;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

interface Facet {
  key: string;
  label: string;
  type: ToulminComponentType;
}

export function facetOf(panelId: string, n: ProjectedNode): Facet {
  switch (panelId) {
    case "claims": {
      const t = n.claimType ?? "unspecified";
      return { key: t, label: cap(t), type: "claim" };
    }
    case "evidence": {
      if (n.componentType === "backing") {
        return { key: "backing", label: "Backing", type: "backing" };
      }
      const t = n.groundsType ?? "unspecified";
      return { key: `grounds:${t}`, label: cap(t), type: "grounds" };
    }
    case "warrants": {
      const t = n.warrantType ?? "unspecified";
      return { key: t, label: cap(t), type: "warrant" };
    }
    case "qualifiers": {
      if (n.componentType === "qualifier") {
        return { key: "qualifier", label: "Qualifier", type: "qualifier" };
      }
      const a = n.addressedStatus;
      const label =
        a === "no"
          ? "Unaddressed rebuttal"
          : a === "partial"
            ? "Partial rebuttal"
            : a === "yes"
              ? "Addressed rebuttal"
              : "Rebuttal";
      return { key: `rebuttal:${a ?? "unknown"}`, label, type: "rebuttal" };
    }
    default:
      return {
        key: n.componentType,
        label: cap(n.componentType),
        type: n.componentType,
      };
  }
}

export function facetKeyOf(panelId: string, n: ProjectedNode): string {
  return facetOf(panelId, n).key;
}

export function computeComposition(panelId: string, nodes: ProjectedNode[]): Composition {
  const rows = new Map<string, FacetRow>();
  const docs = new Set<string>();
  for (const n of nodes) {
    docs.add(n.documentId);
    const f = facetOf(panelId, n);
    const row = rows.get(f.key);
    if (row) row.count += 1;
    else rows.set(f.key, { key: f.key, label: f.label, count: 1, type: f.type });
  }
  return {
    rows: Array.from(rows.values()).sort((a, b) => b.count - a.count),
    documentCount: docs.size,
    total: nodes.length,
  };
}
