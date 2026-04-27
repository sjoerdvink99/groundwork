import { createPortal } from "react-dom";
import { Loader2, Sparkles } from "lucide-react";
import { useRegionGist } from "./gist-api";
import { placeTooltip } from "./tooltip-placement";
import type { ProjectedNode } from "./types";

const TOOLTIP_W = 244;
const TOOLTIP_H = 92;

export interface GistRegion {
  key: string;
  label: string;
  members: ProjectedNode[];
}

interface Props {
  region: GistRegion;
  clientX: number;
  clientY: number;
}

export function RegionGistTooltip({ region, clientX, clientY }: Props) {
  const { data, isError } = useRegionGist(
    region.key,
    region.label,
    region.members.map((n) => n.text),
  );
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
      <div className="flex items-center gap-1.5 border-b px-3 py-1.5">
        <Sparkles size={11} className="shrink-0 text-primary" />
        <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-foreground/75">
          {region.label}
        </span>
        <span className="ml-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">
          {region.members.length}
        </span>
      </div>

      <div className="px-3 py-2.5">
        {isError ? (
          <p className="text-[11px] text-muted-foreground">Summary unavailable.</p>
        ) : data ? (
          <p className="text-[12px] leading-relaxed text-foreground">{data.gist}</p>
        ) : (
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 size={11} className="animate-spin" />
            Summarizing…
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
