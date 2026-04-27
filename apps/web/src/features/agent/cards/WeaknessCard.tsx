import { ArrowRight, Eye, Plus } from "lucide-react";
import type { ToulminComponentType, WeaknessItem, WeaknessKind } from "@/lib/types";
import { useCitationHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { addGenerated } from "@/features/workspace/add";
import { Card } from "./primitives";

const KIND_META: Record<WeaknessKind, { label: string }> = {
  gap: { label: "gap" },
  linchpin: { label: "fragile" },
  counter: { label: "counter" },
};

function Row({ item, corpusId }: { item: WeaknessItem; corpusId: string }) {
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const openDetail = useArgumentDetailStore((s) => s.open);
  const requestOperation = useWorkspaceStore((s) => s.requestOperation);

  const meta = KIND_META[item.kind];
  const targetArg = item.argument_id ?? item.counter_argument_id ?? null;
  const hoverProps = useCitationHover(null, targetArg);

  function action() {
    if (item.kind === "gap" && item.argument_id) {
      requestOperation({
        corpusId,
        operationType: "complete",
        label: "Complete argument",
        argumentIds: [item.argument_id],
      });
    } else if (item.kind === "linchpin" && item.argument_id) {
      selectArgument(item.argument_id);
      openDetail(item.argument_id, item.component_type as ToulminComponentType | undefined);
    } else if (item.kind === "counter" && item.counter_argument_id) {
      addGenerated(corpusId, [
        {
          key: `weakness-counter:${item.counter_argument_id}`,
          argumentId: item.counter_argument_id,
          componentType: "rebuttal",
          text: item.detail,
        },
      ]);
    }
  }

  const actionLabel =
    item.kind === "gap" ? "Complete" : item.kind === "linchpin" ? "Inspect" : "Add";
  const ActionIcon = item.kind === "counter" ? Plus : item.kind === "linchpin" ? Eye : ArrowRight;

  return (
    <div
      {...hoverProps}
      className="flex items-start gap-2 rounded-md border-l-2 border-border py-1 pl-2"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-muted px-1 py-px text-[8px] font-semibold uppercase tracking-wide text-foreground/70">
            {meta.label}
          </span>
          {item.handle && (
            <span className="font-mono text-[9px] text-muted-foreground/60">{item.handle}</span>
          )}
          <span className="text-[10px] font-medium text-foreground/85">{item.title}</span>
        </div>
        <p className="line-clamp-2 text-[9px] leading-snug text-muted-foreground/75">
          {item.detail}
        </p>
      </div>
      <button
        onClick={action}
        className="nodrag mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded-md border border-primary/30 px-1.5 py-0.5 text-[9px] font-medium text-primary transition-colors hover:bg-primary/10"
      >
        {actionLabel}
        <ActionIcon size={9} />
      </button>
    </div>
  );
}

export function WeaknessCard({
  payload,
  corpusId,
}: {
  payload: { items: WeaknessItem[] };
  corpusId: string;
}) {
  if (payload.items.length === 0) {
    return (
      <Card title="Weakest links" accent="--color-rebuttal">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No structural gaps, fragile linchpins, or corpus counter-evidence detected. This selection
          is robust.
        </p>
      </Card>
    );
  }
  return (
    <Card title="Weakest links" accent="--color-rebuttal" count={payload.items.length}>
      <p className="text-[9px] leading-relaxed text-muted-foreground/70">
        Ranked by category — structural gaps, fragile arguments, and corpus counter-evidence in one
        view. Each row offers the next move.
      </p>
      <div className="space-y-1.5">
        {payload.items.map((item, i) => (
          <Row
            key={`${item.kind}-${item.argument_id ?? item.counter_argument_id ?? i}`}
            item={item}
            corpusId={corpusId}
          />
        ))}
      </div>
    </Card>
  );
}
