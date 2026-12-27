import { MARK_INK } from "@/lib/shapes";
import type { SubstrateSpace } from "@/lib/types";
import type { LensStance } from "@/stores/lens-store";
import type { ProjectedNode } from "./types";

export type AttrId =
  | "semantic-x"
  | "semantic-y"
  | "subtype"
  | "origin"
  | "validation"
  | "addressed"
  | "qualifier-strength"
  | "backing-source"
  | "document"
  | "topic"
  | "time"
  | "stance";

type AttrKind = "semantic" | "categorical" | "ordinal" | "temporal";

export type ColorChannel = AttrId | "none";

export interface PanelEncoding {
  x: AttrId;
  y: AttrId;
  color: ColorChannel;
}

export const DEFAULT_ENCODING: PanelEncoding = {
  x: "semantic-x",
  y: "semantic-y",
  color: "none",
};

export interface EncodeContext {
  lensStances: Record<string, LensStance> | null;
  clusterOf: (n: ProjectedNode) => string | null;
  clusterLabel: (id: string) => string;
  documentLabel: (id: string) => string;
}

export interface AttributeDef {
  id: AttrId;
  label: string;
  kind: AttrKind;
  spaces: SubstrateSpace[] | "all";
  value: (n: ProjectedNode, ctx: EncodeContext) => string | number | null;
  domainOrder?: string[];
  format?: (key: string, ctx: EncodeContext) => string;
}

const AXIS_MARGIN = 0.06;

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function subtypeKey(n: ProjectedNode): string | null {
  switch (n.componentType) {
    case "claim":
      return n.claimType ?? null;
    case "grounds":
      return n.groundsType ?? null;
    case "warrant":
      return n.warrantType ?? null;
    default:
      return n.componentType;
  }
}

const STANCE_LABELS: Record<string, string> = {
  support: "Supporting",
  mixed: "Mixed",
  attack: "Opposing",
};

const ATTRIBUTES: AttributeDef[] = [
  {
    id: "semantic-x",
    label: "Semantic X",
    kind: "semantic",
    spaces: "all",
    value: (n) => n.semanticX,
  },
  {
    id: "semantic-y",
    label: "Semantic Y",
    kind: "semantic",
    spaces: "all",
    value: (n) => n.semanticY,
  },
  {
    id: "subtype",
    label: "Type",
    kind: "categorical",
    spaces: "all",
    value: (n) => subtypeKey(n),
    format: (k) => cap(k),
  },
  {
    id: "origin",
    label: "Origin",
    kind: "categorical",
    spaces: "all",
    value: (n) => n.origin ?? null,
    format: (k) => (k === "annotated" ? "Added by analyst" : "Extracted"),
  },
  {
    id: "validation",
    label: "Validation",
    kind: "ordinal",
    spaces: ["warrants"],
    domainOrder: ["rejected", "pending", "modified", "confirmed"],
    value: (n) => n.validationStatus ?? null,
    format: (k) => cap(k),
  },
  {
    id: "addressed",
    label: "Addressed",
    kind: "ordinal",
    spaces: ["qualifiers"],
    domainOrder: ["no", "partial", "yes"],
    value: (n) => (n.componentType === "rebuttal" ? (n.addressedStatus ?? null) : null),
    format: (k) => cap(k),
  },
  {
    id: "qualifier-strength",
    label: "Strength",
    kind: "ordinal",
    spaces: ["qualifiers"],
    domainOrder: ["none", "hedged", "weak", "moderate", "strong"],
    value: (n) => n.qualifierStrength ?? null,
    format: (k) => cap(k),
  },
  {
    id: "backing-source",
    label: "Source",
    kind: "ordinal",
    spaces: ["evidence"],
    domainOrder: ["same_doc", "corpus", "external"],
    value: (n) => n.backingSource ?? null,
    format: (k) => (k === "same_doc" ? "Same doc" : cap(k)),
  },
  {
    id: "document",
    label: "Document",
    kind: "categorical",
    spaces: "all",
    value: (n) => n.documentId,
    format: (k, ctx) => ctx.documentLabel(k),
  },
  {
    id: "topic",
    label: "Topic",
    kind: "categorical",
    spaces: "all",
    value: (n, ctx) => ctx.clusterOf(n),
    format: (k, ctx) => ctx.clusterLabel(k),
  },
  {
    id: "time",
    label: "Time",
    kind: "temporal",
    spaces: "all",
    value: (n) => {
      if (!n.validFrom) return null;
      const t = Date.parse(n.validFrom);
      return Number.isNaN(t) ? null : t;
    },
  },
  {
    id: "stance",
    label: "Stance",
    kind: "ordinal",
    spaces: "all",
    domainOrder: ["attack", "mixed", "support"],
    value: (n, ctx) => ctx.lensStances?.[n.argumentId] ?? null,
    format: (k) => STANCE_LABELS[k] ?? cap(k),
  },
];

const ATTR_BY_ID = new Map(ATTRIBUTES.map((a) => [a.id, a]));

export function isAttributeChannel(channel: ColorChannel): channel is AttrId {
  return ATTR_BY_ID.has(channel as AttrId);
}

export function attribute(id: AttrId): AttributeDef {
  const a = ATTR_BY_ID.get(id);
  if (!a) throw new Error(`unknown attribute ${id}`);
  return a;
}

function inSpace(attr: AttributeDef, space: SubstrateSpace): boolean {
  return attr.spaces === "all" || attr.spaces.includes(space);
}

export function availableAttributes(
  space: SubstrateSpace,
  nodes: ProjectedNode[],
  ctx: EncodeContext,
): AttributeDef[] {
  return ATTRIBUTES.filter((attr) => {
    if (!inSpace(attr, space)) return false;
    if (attr.kind === "semantic") return true;
    return nodes.some((n) => attr.value(n, ctx) !== null);
  });
}

interface AxisTick {
  pos: number;
  label: string;
}

export interface AxisScale {
  attr: AttributeDef;
  position: (n: ProjectedNode) => number | null;
  ticks: AxisTick[];
}

function clampAxis(v: number): number {
  return Math.max(AXIS_MARGIN, Math.min(1 - AXIS_MARGIN, v));
}

function bandPosition(index: number, count: number): number {
  if (count <= 1) return 0.5;
  return AXIS_MARGIN + ((index + 0.5) / count) * (1 - 2 * AXIS_MARGIN);
}

function categoricalDomain(
  attr: AttributeDef,
  nodes: ProjectedNode[],
  ctx: EncodeContext,
): string[] {
  const present = new Set<string>();
  for (const n of nodes) {
    const v = attr.value(n, ctx);
    if (v !== null) present.add(String(v));
  }
  const ordered: string[] = [];
  if (attr.domainOrder) {
    for (const k of attr.domainOrder) if (present.has(k)) ordered.push(k);
  }
  const rest = [...present].filter((k) => !ordered.includes(k)).sort();
  return [...ordered, ...rest];
}

function formatDate(epoch: number): string {
  const d = new Date(epoch);
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short" });
}

const CATEGORICAL_PALETTE = [
  "#6366F1",
  "#EC4899",
  "#14B8A6",
  "#F59E0B",
  "#8B5CF6",
  "#06B6D4",
  "#EF4444",
  "#84CC16",
  "#F97316",
  "#3B82F6",
];

const RAMP_FROM = [219, 234, 254];
const RAMP_TO = [30, 58, 138];

const STANCE_COLORS: Record<string, string> = {
  attack: "#EF4444",
  mixed: "#F59E0B",
  support: "#22C55E",
};

function rampColor(t: number): string {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  const ch = (i: number) => Math.round(RAMP_FROM[i] + (RAMP_TO[i] - RAMP_FROM[i]) * c);
  return `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
}

interface LegendEntry {
  key: string;
  label: string;
  color: string;
}

export interface ColorScale {
  colorOf: (n: ProjectedNode) => string | null;
  keyOf: (n: ProjectedNode) => string | null;
  legend: LegendEntry[];
  continuous: boolean;
}

export function neutralColorScale(): ColorScale {
  return { colorOf: () => MARK_INK, keyOf: () => null, legend: [], continuous: false };
}

export function buildColorScale(
  attr: AttributeDef,
  nodes: ProjectedNode[],
  ctx: EncodeContext,
): ColorScale {
  const keyOf = (n: ProjectedNode) => {
    const v = attr.value(n, ctx);
    return v === null ? null : String(v);
  };

  if (attr.kind === "semantic") {
    return { colorOf: () => null, keyOf: () => null, legend: [], continuous: false };
  }

  if (attr.id === "stance") {
    return {
      colorOf: (n) => {
        const k = keyOf(n);
        return k === null ? null : (STANCE_COLORS[k] ?? null);
      },
      keyOf,
      legend: (["support", "mixed", "attack"] as const)
        .filter((k) => nodes.some((n) => attr.value(n, ctx) === k))
        .map((k) => ({
          key: k,
          label: attr.format ? attr.format(k, ctx) : k,
          color: STANCE_COLORS[k],
        })),
      continuous: false,
    };
  }

  if (attr.kind === "temporal") {
    let min = Infinity;
    let max = -Infinity;
    for (const n of nodes) {
      const v = attr.value(n, ctx);
      if (typeof v === "number") {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    const span = max - min;
    return {
      colorOf: (n) => {
        const v = attr.value(n, ctx);
        if (typeof v !== "number") return null;
        return rampColor(span <= 0 ? 0.5 : (v - min) / span);
      },
      keyOf,
      legend: Number.isFinite(min)
        ? [
            { key: "min", label: formatDate(min), color: rampColor(0) },
            { key: "max", label: formatDate(max), color: rampColor(1) },
          ]
        : [],
      continuous: true,
    };
  }

  const domain = categoricalDomain(attr, nodes, ctx);
  const colorForIndex =
    attr.kind === "ordinal"
      ? (i: number) => rampColor(domain.length <= 1 ? 0.5 : i / (domain.length - 1))
      : (i: number) => CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length];
  const colorByKey = new Map(domain.map((k, i) => [k, colorForIndex(i)]));
  return {
    colorOf: (n) => {
      const k = keyOf(n);
      return k === null ? null : (colorByKey.get(k) ?? null);
    },
    keyOf,
    legend: domain.map((k, i) => ({
      key: k,
      label: attr.format ? attr.format(k, ctx) : k,
      color: colorForIndex(i),
    })),
    continuous: false,
  };
}

export function buildScale(
  attr: AttributeDef,
  nodes: ProjectedNode[],
  ctx: EncodeContext,
): AxisScale {
  if (attr.kind === "semantic") {
    return {
      attr,
      position: (n) => {
        const v = attr.value(n, ctx);
        return typeof v === "number" ? clampAxis(v) : null;
      },
      ticks: [],
    };
  }

  if (attr.kind === "temporal") {
    let min = Infinity;
    let max = -Infinity;
    for (const n of nodes) {
      const v = attr.value(n, ctx);
      if (typeof v === "number") {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    const span = max - min;
    const norm = (v: number) => (span <= 0 ? 0.5 : (v - min) / span);
    const ticks: AxisTick[] =
      span <= 0 || !Number.isFinite(min)
        ? Number.isFinite(min)
          ? [{ pos: 0.5, label: formatDate(min) }]
          : []
        : [
            { pos: clampAxis(0), label: formatDate(min) },
            { pos: clampAxis(norm((min + max) / 2)), label: formatDate((min + max) / 2) },
            { pos: clampAxis(1), label: formatDate(max) },
          ];
    return {
      attr,
      position: (n) => {
        const v = attr.value(n, ctx);
        if (typeof v !== "number") return null;
        return clampAxis(norm(v));
      },
      ticks,
    };
  }

  const domain = categoricalDomain(attr, nodes, ctx);
  const indexByKey = new Map(domain.map((k, i) => [k, i]));
  return {
    attr,
    position: (n) => {
      const v = attr.value(n, ctx);
      if (v === null) return null;
      const idx = indexByKey.get(String(v));
      if (idx === undefined) return null;
      return bandPosition(idx, domain.length);
    },
    ticks: domain.map((k, i) => ({
      pos: bandPosition(i, domain.length),
      label: attr.format ? attr.format(k, ctx) : k,
    })),
  };
}
