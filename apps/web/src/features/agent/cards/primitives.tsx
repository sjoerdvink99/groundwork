import type { ReactNode } from "react";
import { KindMark } from "@/components/KindMark";
import type { CitationHandle, ToulminComponentType } from "@/lib/types";
import { useCitationHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";

const TOULMIN_KINDS: ReadonlySet<string> = new Set([
  "claim",
  "grounds",
  "warrant",
  "backing",
  "qualifier",
  "rebuttal",
]);

function asKind(type: string): ToulminComponentType | null {
  return TOULMIN_KINDS.has(type.toLowerCase())
    ? (type.toLowerCase() as ToulminComponentType)
    : null;
}

export function Card({
  title,
  count,
  children,
}: {
  title: string;
  accent?: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <div className="gw-fade-up mb-3 mt-2">
      <div className="flex items-center gap-1.5 pb-1.5">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
        <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground/80">
          {title}
        </span>
        {count !== undefined && (
          <span className="ml-auto rounded-full bg-muted px-1.5 py-px text-[9px] font-medium tabular-nums text-muted-foreground/70">
            {count}
          </span>
        )}
      </div>
      <div className="space-y-2.5">{children}</div>
    </div>
  );
}

export function Meter({
  label,
  value,
  colorVar,
  delayMs = 0,
  strong = false,
}: {
  label?: string;
  value: number;
  colorVar?: string;
  delayMs?: number;
  strong?: boolean;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2">
      {label && (
        <span
          className={`w-[68px] shrink-0 truncate text-[10px] ${strong ? "font-medium text-foreground/80" : "text-muted-foreground"}`}
        >
          {label}
        </span>
      )}
      <div className={`${strong ? "h-2" : "h-1.5"} flex-1 overflow-hidden rounded-full bg-muted`}>
        <div
          className="gw-grow-bar h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: `var(${colorVar ?? "--color-primary"})`,
            animationDelay: `${delayMs}ms`,
          }}
        />
      </div>
      <span
        className={`w-8 shrink-0 text-right text-[10px] tabular-nums ${strong ? "font-medium text-foreground/80" : "text-muted-foreground/70"}`}
      >
        {pct}%
      </span>
    </div>
  );
}

export function ComponentTag({ type, label }: { type: string; label?: string }) {
  const kind = asKind(type);
  return (
    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium capitalize text-foreground/70">
      {kind && <KindMark type={kind} size={10} />}
      {label ?? type}
    </span>
  );
}

export function HandleChip({
  handle,
  argumentId,
  citation,
}: {
  handle: string;
  argumentId?: string;
  citation?: CitationHandle;
}) {
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const openDetail = useArgumentDetailStore((s) => s.open);

  const argId = citation?.argument_id ?? argumentId;
  const hoverProps = useCitationHover(citation?.component_id ?? null, argId ?? null);
  const type =
    citation && citation.component_type !== "argument"
      ? (citation.component_type as ToulminComponentType)
      : null;

  if (!argId) {
    return (
      <span className="rounded bg-muted px-1 py-px font-mono text-[8px] text-muted-foreground/70">
        {handle}
      </span>
    );
  }

  return (
    <button
      {...hoverProps}
      onClick={(e) => {
        e.stopPropagation();
        selectArgument(argId);
        openDetail(argId, type ?? undefined);
      }}
      className="nodrag inline-flex items-center gap-0.5 rounded bg-muted px-1 py-px font-mono text-[8px] font-medium leading-none text-muted-foreground transition-transform hover:scale-105"
      title="Hover to locate in the spaces, click for details"
    >
      {type && <KindMark type={type} size={8} />}
      {handle}
    </button>
  );
}
