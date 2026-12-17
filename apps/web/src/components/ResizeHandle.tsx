interface Props {
  onDelta: (delta: number) => void;
}

export function ResizeHandle({ onDelta }: Props) {
  function handleMouseDown(event: React.MouseEvent) {
    event.preventDefault();
    let lastX = event.clientX;

    function onMove(move: MouseEvent) {
      onDelta(move.clientX - lastX);
      lastX = move.clientX;
    }

    function onUp() {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  return (
    <div
      className="w-1 shrink-0 cursor-col-resize bg-border/30 transition-colors hover:bg-border/70"
      onMouseDown={handleMouseDown}
    />
  );
}
