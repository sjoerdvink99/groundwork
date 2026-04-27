import { useEffect, useRef, useState } from "react";
import { MARK_INK } from "@/lib/shapes";
import {
  isAttributeChannel,
  type AttrId,
  type AttributeDef,
  type ColorChannel,
} from "./attributes";

function useOutsideClose(open: boolean, close: () => void) {
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("mousedown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return rootRef;
}

interface Props {
  axis: "x" | "y";
  current: AttrId;
  options: AttributeDef[];
  onSelect: (attr: AttrId) => void;
  openUp?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function AxisControl({ axis, current, options, onSelect, openUp, className, style }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useOutsideClose(open, () => setOpen(false));
  const label = options.find((o) => o.id === current)?.label ?? "—";
  const menuPosition =
    axis === "y"
      ? "left-7 top-1/2 -translate-y-1/2"
      : `left-1/2 -translate-x-1/2 ${openUp ? "bottom-7" : "top-7"}`;

  return (
    <div ref={rootRef} className={`absolute z-20 ${className ?? ""}`} style={style}>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        title={`${axis.toUpperCase()} axis — ${label}`}
        style={
          axis === "y" ? { writingMode: "vertical-rl", transform: "rotate(180deg)" } : undefined
        }
        className={`inline-flex items-center gap-1 rounded-md border bg-card/85 text-[9px] font-medium tabular-nums text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground ${
          axis === "y" ? "px-0.5 py-1.5" : "px-1.5 py-0.5"
        } ${open ? "text-foreground" : ""}`}
      >
        <span className="font-semibold text-foreground/60">{axis === "x" ? "↔" : "↕"}</span>
        <span className={axis === "y" ? "max-h-[92px] truncate" : "max-w-[92px] truncate"}>
          {label}
        </span>
      </button>

      {open && (
        <div
          className={`absolute ${menuPosition} z-30 w-36 overflow-hidden rounded-lg border bg-popover py-1 shadow-xl`}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {options.map((opt) => (
            <button
              key={opt.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(opt.id);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between px-2.5 py-1 text-left text-[11px] transition-colors hover:bg-accent ${
                opt.id === current ? "font-semibold text-foreground" : "text-muted-foreground"
              }`}
            >
              {opt.label}
              {opt.id === current && <span className="text-[9px] text-primary">●</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface ColorProps {
  current: ColorChannel;
  options: AttributeDef[];
  onSelect: (channel: ColorChannel) => void;
  openUp?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export function ColorControl({ current, options, onSelect, openUp, className, style }: ColorProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useOutsideClose(open, () => setOpen(false));
  const active = isAttributeChannel(current);
  const label = active ? (options.find((o) => o.id === current)?.label ?? "—") : "None";

  return (
    <div ref={rootRef} className={`absolute z-20 ${className ?? ""}`} style={style}>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        title={`Color by — ${label}`}
        className={`inline-flex items-center gap-1 rounded-md border bg-card/85 px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground ${
          open || active ? "text-foreground" : ""
        }`}
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{
            background: active
              ? "conic-gradient(#6366F1,#EC4899,#14B8A6,#F59E0B,#6366F1)"
              : MARK_INK,
          }}
        />
        <span className="max-w-[92px] truncate">{label}</span>
      </button>

      {open && (
        <div
          className={`absolute right-0 z-30 w-40 overflow-hidden rounded-lg border bg-popover py-1 shadow-xl ${openUp ? "bottom-7" : "top-7"}`}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSelect("none");
              setOpen(false);
            }}
            title="No color — shape alone carries the component type"
            className={`flex w-full items-center justify-between px-2.5 py-1 text-left text-[11px] transition-colors hover:bg-accent ${
              active ? "text-muted-foreground" : "font-semibold text-foreground"
            }`}
          >
            None (default)
            {!active && <span className="text-[9px] text-primary">●</span>}
          </button>
          {options.map((opt) => (
            <button
              key={opt.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(opt.id);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between px-2.5 py-1 text-left text-[11px] transition-colors hover:bg-accent ${
                opt.id === current ? "font-semibold text-foreground" : "text-muted-foreground"
              }`}
            >
              {opt.label}
              {opt.id === current && <span className="text-[9px] text-primary">●</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
