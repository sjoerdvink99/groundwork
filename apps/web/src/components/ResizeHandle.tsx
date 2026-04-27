import { useRef } from "react";

interface Props {
  direction: "horizontal" | "vertical";
  onDelta: (delta: number) => void;
}

export function ResizeHandle({ direction, onDelta }: Props) {
  const dragging = useRef(false);
  const lastPos = useRef(0);

  function handleMouseDown(e: React.MouseEvent) {
    e.preventDefault();
    dragging.current = true;
    lastPos.current = direction === "horizontal" ? e.clientX : e.clientY;

    function onMove(me: MouseEvent) {
      if (!dragging.current) return;
      const pos = direction === "horizontal" ? me.clientX : me.clientY;
      onDelta(pos - lastPos.current);
      lastPos.current = pos;
    }

    function onUp() {
      dragging.current = false;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  return (
    <div
      className={
        direction === "horizontal"
          ? "w-1 shrink-0 cursor-col-resize bg-border/30 transition-colors hover:bg-border/70"
          : "h-1 shrink-0 cursor-row-resize bg-border/30 transition-colors hover:bg-border/70"
      }
      onMouseDown={handleMouseDown}
    />
  );
}
