import { createPortal } from "react-dom";
import { KindMark } from "@/components/KindMark";
import type { ToulminComponentType } from "@/lib/types";
import type { PhantomKind, PhantomNode } from "./phantoms";
import { placeTooltip } from "./tooltip-placement";

const TOOLTIP_W = 272;
const TOOLTIP_H = 220;

const KIND_META: Record<PhantomKind, { type: ToulminComponentType; copy: string }> = {
  claim: { type: "claim", copy: "your claim" },
  evidence: { type: "grounds", copy: "your evidence" },
  backing: { type: "backing", copy: "your backing" },
  warrant: { type: "warrant", copy: "your warrant" },
  qualifier: { type: "qualifier", copy: "your qualifier" },
  rebuttal: { type: "rebuttal", copy: "your rebuttal" },
};

interface Props {
  phantom: PhantomNode;
  clientX: number;
  clientY: number;
}

export function PhantomTooltip({ phantom, clientX, clientY }: Props) {
  const { type, copy } = KIND_META[phantom.kind];
  const { left, top } = placeTooltip(clientX, clientY, TOOLTIP_W, TOOLTIP_H);

  return createPortal(
    <div
      style={{
        position: "fixed",
        left,
        top,
        width: TOOLTIP_W,
        pointerEvents: "none",
        zIndex: 9999,
      }}
      className="overflow-hidden rounded-lg border border-dashed bg-popover shadow-lg"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="inline-flex items-center gap-1.5 rounded border border-dashed bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground/75">
          <KindMark type={type} size={11} variant="outline" strokeWidth={1.5} />
          {phantom.label}
        </span>
        <span className="text-[11px] text-muted-foreground">{copy}</span>
        <span className="ml-auto text-[10px] text-muted-foreground/60">not in the corpus</span>
      </div>

      <p className="line-clamp-3 px-3 py-2.5 text-[12px] leading-relaxed text-foreground">
        {phantom.text}
      </p>

      {phantom.neighbors.length > 0 && (
        <div className="space-y-1.5 border-t px-3 py-2.5">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground/70">
            Nearest in corpus — why it sits here
          </p>
          {phantom.neighbors.slice(0, 3).map((n) => (
            <div key={n.component_id} className="flex items-start gap-2">
              <span className="w-8 shrink-0 text-right text-[10px] font-semibold tabular-nums text-muted-foreground">
                {Math.round(n.similarity * 100)}%
              </span>
              <p className="line-clamp-1 min-w-0 flex-1 text-[10px] leading-snug text-muted-foreground">
                {n.text}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
