import { createPortal } from "react-dom";
import { KindMark } from "@/components/KindMark";
import type { Document } from "@/lib/types";
import { placeTooltip } from "./tooltip-placement";
import type { ProjectedNode } from "./types";

interface Props {
  node: ProjectedNode;
  doc: Document | undefined;
  clientX: number;
  clientY: number;
}

function typeVariant(node: ProjectedNode): string | null {
  return node.claimType ?? node.groundsType ?? node.warrantType ?? null;
}

function formatVariant(s: string): string {
  return s.replace(/_/g, " ");
}

function formatCitation(doc: Document): string {
  if (!doc.authors.length) return doc.filename;
  const lastName = doc.authors[0].split(" ").at(-1) ?? doc.authors[0];
  const suffix = doc.authors.length > 1 ? " et al." : "";
  return doc.year ? `${lastName}${suffix} (${doc.year})` : `${lastName}${suffix}`;
}

function formatYearMonth(iso: string): string {
  return iso.slice(0, 7);
}

const TOOLTIP_W = 256;
const TOOLTIP_H = 200;

export function NodeTooltip({ node, doc, clientX, clientY }: Props) {
  const variant = typeVariant(node);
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
      className="overflow-hidden rounded-lg border bg-popover shadow-lg"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <span className="inline-flex items-center gap-1.5 rounded border bg-muted px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground/75">
          <KindMark type={node.componentType} size={11} />
          {node.componentType}
        </span>
        {variant && (
          <span className="text-[11px] capitalize text-muted-foreground">
            {formatVariant(variant)}
          </span>
        )}
        {node.addressedStatus && (
          <span
            className={`ml-auto text-[10px] font-semibold ${
              node.addressedStatus === "no"
                ? "text-destructive"
                : node.addressedStatus === "partial"
                  ? "text-amber-500"
                  : "text-green-600"
            }`}
          >
            {node.addressedStatus}
          </span>
        )}
      </div>

      <p className="line-clamp-3 px-3 py-2.5 text-[12px] leading-relaxed text-foreground">
        {node.text}
      </p>

      <div className="space-y-2 border-t px-3 py-2.5">
        {doc && (
          <p className="truncate text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">{formatCitation(doc)}</span>
          </p>
        )}

        {(node.validFrom || node.validUntil) && (
          <p className="text-[10px] text-muted-foreground/70">
            {node.validFrom ? formatYearMonth(node.validFrom) : "—"}
            {" – "}
            {node.validUntil ? formatYearMonth(node.validUntil) : "ongoing"}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
