import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const VIEWPORT_PAD = 8;

function clampToViewport(x: number, y: number, w: number, h: number) {
  return {
    left: Math.max(VIEWPORT_PAD, Math.min(x, window.innerWidth - w - VIEWPORT_PAD)),
    top: Math.max(VIEWPORT_PAD, Math.min(y, window.innerHeight - h - VIEWPORT_PAD)),
  };
}

interface ContextMenuProps {
  x: number;
  y: number;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}

export function ContextMenu({ x, y, width = 210, onClose, children }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { height, width: measuredWidth } = menu.getBoundingClientRect();
    setPosition(clampToViewport(x, y, measuredWidth, height));
  }, [x, y]);

  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    }
    function handleWheel(e: WheelEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose();
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("wheel", handleWheel, true);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("wheel", handleWheel, true);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menuRef}
      style={{
        position: "fixed",
        left: position?.left ?? x,
        top: position?.top ?? y,
        width,
        zIndex: 9999,
        visibility: position ? "visible" : "hidden",
      }}
      className="overflow-hidden rounded-lg border bg-popover py-1 shadow-xl"
    >
      {children}
    </div>,
    document.body,
  );
}

export function ContextMenuHeader({ children }: { children: ReactNode }) {
  return (
    <div className="border-b px-3 py-2">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {children}
      </span>
    </div>
  );
}

export function ContextMenuGroup({ children }: { children: ReactNode }) {
  return <div className="border-t pt-1 first:border-t-0 first:pt-0">{children}</div>;
}

export function ContextMenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pb-0.5 pt-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/60">
      {children}
    </div>
  );
}

interface ContextMenuItemProps {
  icon?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export function ContextMenuItem({
  icon,
  disabled,
  destructive,
  onSelect,
  children,
}: ContextMenuItemProps) {
  return (
    <button
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] transition-colors hover:bg-accent active:bg-accent/80 disabled:pointer-events-none disabled:opacity-40 ${
        destructive ? "text-destructive" : "text-foreground"
      }`}
    >
      {icon && <span className="shrink-0 text-muted-foreground">{icon}</span>}
      {children}
    </button>
  );
}
