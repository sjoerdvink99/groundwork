import type { ToulminComponentNode, ToulminComponentType } from "@/lib/types";
import type { ProjectedNode } from "./types";
import {
  attribute,
  buildColorScale,
  buildScale,
  isAttributeChannel,
  neutralColorScale,
  type AxisScale,
  type ColorScale,
  type EncodeContext,
  type PanelEncoding,
} from "./attributes";

const MARGIN = 0.05;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function projectNodes(
  nodes: ToulminComponentNode[],
  types: ToulminComponentType[],
): ProjectedNode[] {
  return nodes
    .filter(
      (n) =>
        types.includes(n.component_type as ToulminComponentType) &&
        n.projection_x != null &&
        n.projection_y != null,
    )
    .map((n) => {
      const semanticX = clamp(n.projection_x!, MARGIN, 1 - MARGIN);
      const semanticY = clamp(n.projection_y!, MARGIN, 1 - MARGIN);
      return {
        id: n.id,
        argumentId: n.argument_id,
        documentId: n.document_id,
        componentType: n.component_type as ToulminComponentType,
        text: n.text,
        origin: n.origin,
        claimType: n.claim_type,
        groundsType: n.grounds_type,
        warrantType: n.warrant_type,
        validationStatus: n.validation_status,
        addressedStatus: n.addressed,
        qualifierStrength: n.qualifier_strength,
        backingSource: n.backing_source,
        topicClusterId: n.topic_cluster_id ?? null,
        validFrom: n.valid_from,
        validUntil: n.valid_until,
        semanticX,
        semanticY,
        x: semanticX,
        y: semanticY,
      };
    });
}

export interface EncodedPanel {
  nodes: ProjectedNode[];
  xScale: AxisScale;
  yScale: AxisScale;
  colorScale: ColorScale;
}

export function encodePanel(
  nodes: ProjectedNode[],
  encoding: PanelEncoding,
  ctx: EncodeContext,
): EncodedPanel {
  const xScale = buildScale(attribute(encoding.x), nodes, ctx);
  const yScale = buildScale(attribute(encoding.y), nodes, ctx);
  const colorScale = isAttributeChannel(encoding.color)
    ? buildColorScale(attribute(encoding.color), nodes, ctx)
    : neutralColorScale();
  const encoded = nodes.map((n) => {
    const x = xScale.position(n);
    const y = yScale.position(n);
    return { ...n, x: x ?? n.semanticX, y: y ?? n.semanticY };
  });
  return { nodes: encoded, xScale, yScale, colorScale };
}
