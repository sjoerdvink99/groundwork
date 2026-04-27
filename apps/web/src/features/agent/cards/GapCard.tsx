import { ArrowRight } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import type { GapItem, ToulminComponentType } from "@/lib/types";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { Card, HandleChip } from "./primitives";

const GAP_META: Record<GapItem["gap_type"], { label: string; type: ToulminComponentType }> = {
  missing_warrant: { label: "Missing Warrant", type: "warrant" },
  missing_backing: { label: "Missing Backing", type: "backing" },
  unaddressed_rebuttal: { label: "Unaddressed Rebuttal", type: "rebuttal" },
};

export function GapCard({
  items,
  corpusId,
  argTags,
}: {
  items: GapItem[];
  corpusId: string;
  argTags?: Record<string, string>;
}) {
  if (items.length === 0) {
    return (
      <Card title="Detected Gaps" accent="--color-rebuttal">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No structural gaps detected — the selected arguments carry a warrant and backing, with no
          unaddressed rebuttals.
        </p>
      </Card>
    );
  }

  function completeGap(argId: string) {
    useWorkspaceStore.getState().requestOperation({
      corpusId,
      operationType: "complete",
      label: "Complete argument",
      argumentIds: [argId],
    });
  }

  const grouped = items.reduce<Record<string, GapItem[]>>((acc, item) => {
    (acc[item.gap_type] ??= []).push(item);
    return acc;
  }, {});

  return (
    <Card title="Detected Gaps" accent="--color-rebuttal" count={items.length}>
      {Object.entries(grouped).map(([gapType, gapItems]) => {
        const meta = GAP_META[gapType as GapItem["gap_type"]];
        return (
          <div key={gapType} className="space-y-1.5">
            <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium text-foreground/70">
              <KindMark type={meta.type} size={10} />
              {meta.label}
            </span>
            <div className="space-y-1.5">
              {gapItems.slice(0, 5).map((item, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded-md border-l-2 border-border pl-2"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <HandleChip
                      handle={argTags?.[item.argument_id] ?? "arg"}
                      argumentId={item.argument_id}
                    />
                    {item.description && (
                      <p className="text-[10px] leading-relaxed text-muted-foreground">
                        {item.description}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => completeGap(item.argument_id)}
                    className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded-md border border-primary/30 px-1.5 py-0.5 text-[9px] font-medium text-primary transition-colors hover:bg-primary/10"
                  >
                    Complete
                    <ArrowRight size={9} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
