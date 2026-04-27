import { TOULMIN_COLORS } from "@/lib/colors";
import { MARK_INK } from "@/lib/shapes";
import { RELATION_STYLES } from "@/features/workspace/edges";
import type { ToulminEdgeType } from "@/lib/types";

interface Entry {
  label: string;
  hint: string;
  color: string;
  dash: string | undefined;
  width: number;
}

export interface RelationLegendProps {
  hasStructure: boolean;
  corpusRelations: ToulminEdgeType[];
  hasAuthored: boolean;
  hasStance: boolean;
  hasPlacement: boolean;
}

function entries({
  hasStructure,
  corpusRelations,
  hasAuthored,
  hasStance,
  hasPlacement,
}: RelationLegendProps): Entry[] {
  const list: Entry[] = [];
  if (hasStructure)
    list.push({
      label: "argument structure",
      hint: "How a component supports its claim inside one argument — extracted from the documents",
      color: "var(--color-muted-foreground)",
      dash: undefined,
      width: 1.5,
    });
  for (const relation of corpusRelations) {
    const style = RELATION_STYLES[relation];
    list.push({
      label: style.label,
      hint: "A relation between claims in different arguments — extracted from the documents",
      color: "var(--color-muted-foreground)",
      dash: "3 3",
      width: 1,
    });
  }
  if (hasAuthored)
    list.push({
      label: "you drew",
      hint: "A link you authored on the workspace — part of your analysis",
      color: TOULMIN_COLORS.grounds,
      dash: undefined,
      width: 2,
    });
  if (hasStance)
    list.push({
      label: "computed stance",
      hint: "Bearing on a claim under test, computed from the current verdict — not stored in the graph",
      color: TOULMIN_COLORS.backing,
      dash: "4 3",
      width: 1.6,
    });
  if (hasPlacement)
    list.push({
      label: "nearest in corpus",
      hint: "Why this authored node sits here — similarity used to place it, not a relation",
      color: MARK_INK,
      dash: "1 3",
      width: 1,
    });
  return list;
}

export function RelationLegend(props: RelationLegendProps) {
  const items = entries(props);
  if (items.length < 2) return null;
  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-border bg-card/95 px-2 py-1 shadow-sm">
      {items.map((entry) => (
        <span key={entry.label} className="flex items-center gap-1" title={entry.hint}>
          <svg width={16} height={6} aria-hidden className="shrink-0">
            <line
              x1={0}
              y1={3}
              x2={16}
              y2={3}
              stroke={entry.color}
              strokeWidth={entry.width}
              strokeDasharray={entry.dash}
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[9px] font-medium text-muted-foreground/80">{entry.label}</span>
        </span>
      ))}
    </div>
  );
}
