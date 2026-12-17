import { useMemo } from "react";
import { useArgumentGraph } from "@/features/argument-graph/api";
import { useUIStore } from "@/stores/ui-store";
import { useLensStore } from "@/stores/lens-store";
import type { SubstrateSpace, ToulminComponentType } from "@/lib/types";
import { attribute, buildColorScale, isAttributeChannel, type EncodeContext } from "./attributes";
import { buildArgToCluster } from "./clusters";
import { projectNodes } from "./layout";

const SPACE_TYPES: Record<SubstrateSpace, ToulminComponentType[]> = {
  claims: ["claim"],
  evidence: ["grounds", "backing"],
  warrants: ["warrant"],
  qualifiers: ["qualifier", "rebuttal"],
};

export function useBridgeColors(corpusId: string | null): Map<string, string> {
  const { data } = useArgumentGraph(corpusId ?? "");
  const panelEncodings = useUIStore((s) => s.panelEncodings);
  const visibleComponents = useUIStore((s) => s.visibleComponents);
  const lens = useLensStore((s) => s.lens);

  return useMemo(() => {
    const map = new Map<string, string>();
    if (!data) return map;
    const argToCluster = buildArgToCluster(data.nodes);
    const ctx: EncodeContext = {
      lensStances: lens?.stanceByArgument ?? null,
      clusterOf: (n) => argToCluster.get(n.argumentId) ?? null,
      clusterLabel: (id) => id,
      documentLabel: (id) => id,
    };
    for (const [space, types] of Object.entries(SPACE_TYPES) as [
      SubstrateSpace,
      ToulminComponentType[],
    ][]) {
      const encoding = panelEncodings[space];
      if (!encoding || !isAttributeChannel(encoding.color)) continue;
      const visible = types.filter((type) => visibleComponents[type]);
      const base = projectNodes(data.nodes, visible);
      const scale = buildColorScale(attribute(encoding.color), base, ctx);
      for (const n of base) {
        const color = scale.colorOf(n);
        if (color) map.set(n.id, color);
      }
    }
    return map;
  }, [data, panelEncodings, visibleComponents, lens]);
}
