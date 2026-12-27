import { KindMark } from "@/components/KindMark";
import { TOULMIN_COLORS } from "@/lib/colors";
import type { ToulminComponentType } from "@/lib/types";

const KINDS = Object.keys(TOULMIN_COLORS) as ToulminComponentType[];

interface Props {
  counts: Map<ToulminComponentType, number>;
  recolored: ReadonlySet<ToulminComponentType>;
  hidden: ReadonlySet<ToulminComponentType>;
  onToggle: (kind: ToulminComponentType) => void;
}

export function KindLegend({ counts, recolored, hidden, onToggle }: Props) {
  return (
    <div className="-ml-1.5 flex flex-wrap items-center gap-1" role="group" aria-label="Highlights">
      {KINDS.filter((kind) => counts.has(kind)).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={!hidden.has(kind)}
          onClick={() => onToggle(kind)}
          title={hidden.has(kind) ? `Highlight ${kind}` : `Hide ${kind} highlights`}
          className="flex h-6 items-center gap-1.5 rounded-md px-1.5 text-[11px] capitalize text-foreground/80 transition-colors hover:bg-accent aria-[pressed=false]:opacity-40"
        >
          <KindMark
            type={kind}
            size={12}
            color={recolored.has(kind) ? undefined : TOULMIN_COLORS[kind]}
          />
          {kind}
          <span className="tabular-nums text-muted-foreground">{counts.get(kind)}</span>
        </button>
      ))}
    </div>
  );
}
