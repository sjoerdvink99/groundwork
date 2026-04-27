import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import type { Composition, PanelFilter } from "./composition";

interface Props {
  labelPosition: "top" | "bottom";
  composition: Composition;
  filteredCount: number;
  filter: PanelFilter | null;
  onFilterChange: (filter: PanelFilter | null) => void;
}

const POPOVER_W = 224;
const GAP = 5;

type Coords = { left: number; top?: number; bottom?: number };

export function PanelCompositionPill({
  labelPosition,
  composition,
  filteredCount,
  filter,
  onFilterChange,
}: Props) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coords | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | null>(null);

  const { rows, documentCount, total } = composition;
  const max = rows.length ? rows[0].count : 1;
  const active = filter !== null;

  function cancelClose() {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }
  function openNow() {
    cancelClose();
    setOpen(true);
  }
  function scheduleClose() {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpen(false), 120);
  }

  useEffect(() => cancelClose, []);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - POPOVER_W - 8));
    setCoords(
      labelPosition === "bottom"
        ? { left, bottom: window.innerHeight - r.top + GAP }
        : { left, top: r.bottom + GAP },
    );
  }, [open, labelPosition]);

  return (
    <span
      className="pointer-events-auto relative"
      onMouseEnter={openNow}
      onMouseLeave={scheduleClose}
    >
      <button
        ref={btnRef}
        type="button"
        onClick={() => active && onFilterChange(null)}
        title={filter ? `Filtered to “${filter.label}” — click to clear` : undefined}
        className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[8px] font-medium tabular-nums transition-colors ${
          active
            ? "bg-primary/15 text-primary"
            : "bg-muted text-muted-foreground/70 hover:bg-accent hover:text-foreground"
        }`}
      >
        {active ? `${filteredCount}/${total}` : total}
        <ChevronDown size={8} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        coords &&
        rows.length > 0 &&
        createPortal(
          <div
            onMouseEnter={openNow}
            onMouseLeave={scheduleClose}
            style={{
              position: "fixed",
              left: coords.left,
              top: coords.top,
              bottom: coords.bottom,
              width: POPOVER_W,
              maxHeight: "60vh",
              zIndex: 9999,
            }}
            className="overflow-y-auto rounded-lg border bg-popover p-1.5 shadow-xl"
          >
            <div className="space-y-0.5">
              {rows.map((r) => {
                const isActive = r.key === filter?.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => onFilterChange(isActive ? null : { key: r.key, label: r.label })}
                    className={`flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left transition-colors ${
                      isActive ? "bg-primary/10" : "hover:bg-accent"
                    }`}
                  >
                    <span style={{ opacity: active && !isActive ? 0.3 : 1 }}>
                      <KindMark type={r.type} size={12} />
                    </span>
                    <span
                      className={`flex-1 truncate text-[11px] ${
                        isActive ? "font-medium text-foreground" : "text-foreground/80"
                      }`}
                    >
                      {r.label}
                    </span>
                    <span className="shrink-0 tabular-nums text-[10px] text-muted-foreground">
                      {r.count}
                    </span>
                    <span className="relative h-1 w-9 shrink-0 overflow-hidden rounded-full bg-muted">
                      <span
                        className="absolute inset-y-0 left-0 rounded-full bg-muted-foreground/60"
                        style={{ width: `${(r.count / max) * 100}%` }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-1 border-t px-1.5 pt-1 text-[9px] text-muted-foreground">
              {active ? (
                <button
                  type="button"
                  onClick={() => onFilterChange(null)}
                  className="hover:text-foreground"
                >
                  Clear filter · {total} total across {documentCount} doc
                  {documentCount === 1 ? "" : "s"}
                </button>
              ) : (
                <span>
                  across {documentCount} document{documentCount === 1 ? "" : "s"} · click a row to
                  filter
                </span>
              )}
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
