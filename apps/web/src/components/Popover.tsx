import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { computePopoverLayout, type PopoverLayout } from "./popover-layout";

interface Props {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  width?: number | "anchor";
  offset?: number;
}

export function Popover({
  anchorRef,
  open,
  onClose,
  children,
  align = "left",
  width = 280,
  offset = 6,
}: Props) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<PopoverLayout | null>(null);

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    const el = popoverRef.current;
    if (!anchor || !el) return;

    const rect = anchor.getBoundingClientRect();
    const resolvedWidth = width === "anchor" ? rect.width : width;

    el.style.width = `${resolvedWidth}px`;
    el.style.maxHeight = "";

    setLayout(
      computePopoverLayout({
        anchor: rect,
        viewport: {
          width: document.documentElement.clientWidth,
          height: document.documentElement.clientHeight,
        },
        contentHeight: el.scrollHeight,
        width: resolvedWidth,
        align,
        offset,
      }),
    );
  }, [anchorRef, align, width, offset]);

  useLayoutEffect(() => {
    if (!open) {
      setLayout(null);
      return;
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onClose);
    };
  }, [open, anchorRef, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        position: "fixed",
        left: layout?.left ?? 0,
        top: layout?.top ?? 0,
        width: layout?.width ?? (width === "anchor" ? undefined : width),
        maxHeight: layout?.maxHeight,
        visibility: layout ? "visible" : "hidden",
        zIndex: 9999,
      }}
      className="gw-scroll overflow-y-auto overflow-x-hidden rounded-lg border bg-popover shadow-xl"
    >
      {children}
    </div>,
    document.body,
  );
}
