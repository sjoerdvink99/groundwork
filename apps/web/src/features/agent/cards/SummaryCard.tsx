import type { SummarizePayload, SummaryClaim } from "@/lib/types";
import { useArgumentHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { KindMark } from "@/components/KindMark";
import { Card } from "./primitives";

function ClaimLine({ claim }: { claim: SummaryClaim }) {
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const hoverProps = useArgumentHover(claim.argument_id);
  const openDetail = useArgumentDetailStore((s) => s.open);

  return (
    <button
      {...hoverProps}
      onClick={() => {
        selectArgument(claim.argument_id);
        openDetail(claim.argument_id, "claim");
      }}
      className="nodrag flex w-full items-start gap-1.5 rounded-md border border-transparent px-1.5 py-1 text-left transition-colors hover:border-border hover:bg-muted/50"
      title="Highlight in the spaces and open details"
    >
      {claim.handle && (
        <span className="mt-px inline-flex shrink-0 items-center gap-0.5 rounded bg-muted px-1 py-px text-[9px] font-semibold leading-none text-foreground/70">
          <KindMark type="claim" size={9} />
          {claim.handle}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[10px] leading-snug text-foreground/85">
          {claim.text}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[8px] tabular-nums text-muted-foreground/60">
          <span>{claim.grounds_count} grounds</span>
          <span className={claim.has_warrant ? "" : "text-muted-foreground/40"}>
            {claim.has_warrant ? "warranted" : "no warrant"}
          </span>
          {claim.backed && <span className="font-medium text-foreground/70">backed</span>}
        </span>
      </span>
    </button>
  );
}

export function SummaryCard({ payload }: { payload: SummarizePayload }) {
  if (payload.themes.length === 0) {
    return (
      <Card title="Overview" accent="--color-claim">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No claims to summarize in the current selection.
        </p>
      </Card>
    );
  }
  return (
    <Card title="Overview" accent="--color-claim">
      <p className="text-[9px] leading-relaxed text-muted-foreground/70">
        {payload.argument_count} argument{payload.argument_count !== 1 ? "s" : ""} across{" "}
        {payload.themes.length} theme{payload.themes.length !== 1 ? "s" : ""}. Click a claim to
        locate it in the spaces.
      </p>
      <div className="space-y-2.5">
        {payload.themes.map((theme) => (
          <div key={theme.label} className="space-y-0.5">
            <div className="flex items-center gap-1.5 px-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
              <span className="text-[9px] font-semibold uppercase capitalize tracking-wide text-muted-foreground/70">
                {theme.label}
              </span>
              <span className="text-[9px] tabular-nums text-muted-foreground/50">
                {theme.claims.length}
              </span>
            </div>
            {theme.claims.map((claim) => (
              <ClaimLine key={claim.argument_id} claim={claim} />
            ))}
          </div>
        ))}
      </div>

      {payload.convergences.length > 0 && (
        <div className="space-y-1 border-t pt-2">
          <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/60">
            Shared reasoning
          </span>
          {payload.convergences.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-[74px] shrink-0 truncate font-mono text-[9px] text-muted-foreground/70">
                {c.handle_a} ↔ {c.handle_b}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className="gw-grow-bar h-full rounded-full bg-muted-foreground/60"
                  style={{
                    width: `${Math.round(c.similarity * 100)}%`,
                    animationDelay: `${i * 45}ms`,
                  }}
                />
              </div>
              <span className="w-8 shrink-0 text-right text-[9px] tabular-nums text-muted-foreground/60">
                {Math.round(c.similarity * 100)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
