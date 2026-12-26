import { MoreHorizontal, X } from "lucide-react";

const BUTTON =
  "nodrag rounded p-0.5 text-muted-foreground/60 transition-all hover:bg-accent hover:text-foreground";

function openContextMenu(event: React.MouseEvent<HTMLButtonElement>) {
  event.stopPropagation();
  const { left, bottom } = event.currentTarget.getBoundingClientRect();
  event.currentTarget.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: left,
      clientY: bottom + 4,
    }),
  );
}

function NodeMenuButton({ size = 12, className = "" }: { size?: number; className?: string }) {
  return (
    <button
      type="button"
      onClick={openContextMenu}
      title="Actions"
      aria-label="Actions"
      className={`${BUTTON} ${className}`}
    >
      <MoreHorizontal size={size} />
    </button>
  );
}

export function FloatingMenuButton() {
  return (
    <NodeMenuButton
      size={16}
      className="absolute right-1 top-1 z-10 bg-card/90 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
    />
  );
}

export function NodeActions({
  removeTitle,
  onRemove,
}: {
  removeTitle: string;
  onRemove: () => void;
}) {
  return (
    <span className="ml-auto flex shrink-0 items-center">
      <NodeMenuButton />
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onRemove();
        }}
        title={removeTitle}
        aria-label={removeTitle}
        className={`${BUTTON} opacity-0 focus-visible:opacity-100 group-hover:opacity-100`}
      >
        <X size={11} />
      </button>
    </span>
  );
}
