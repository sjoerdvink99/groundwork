import { useReactFlow } from "@xyflow/react";
import { Maximize2, Minus, Plus, Redo2, Scale, Trash2, Undo2, Wand2 } from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { AddNodeMenu } from "./AddNodeMenu";
import { CanvasSettingsMenu } from "./CanvasSettingsMenu";
import { ExportMenu } from "./ExportMenu";

const BTN =
  "flex h-6 w-6 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35";

export function CanvasControls({
  corpusId,
  corpusName,
  onRelayout,
  balanceMode,
  onToggleBalance,
  wrapperRef,
}: {
  corpusId: string;
  corpusName: string;
  onRelayout: () => void;
  balanceMode: boolean;
  onToggleBalance: () => void;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  const { undo, redo, clear } = useWorkspaceStore.getState();
  const canUndo = useWorkspaceStore((s) => Boolean(s.histories[corpusId]?.past.length));
  const canRedo = useWorkspaceStore((s) => Boolean(s.histories[corpusId]?.future.length));
  const saveFailed = useWorkspaceStore((s) => s.saveFailed);

  return (
    <>
      {saveFailed && (
        <p className="pointer-events-auto rounded-md border border-destructive/40 bg-card px-2 py-1 text-[11px] text-destructive shadow-sm">
          This browser cannot save your workspace. Export it before you close the tab.
        </p>
      )}
      <div className="pointer-events-auto flex shrink-0 divide-x divide-border overflow-hidden rounded-md border border-border bg-card/95 shadow-sm backdrop-blur">
        <AddNodeMenu corpusId={corpusId} buttonClass={BTN} />
        <button
          onClick={() => undo(corpusId)}
          disabled={!canUndo}
          title="Undo (Cmd or Ctrl + Z)"
          className={BTN}
        >
          <Undo2 size={12} />
        </button>
        <button
          onClick={() => redo(corpusId)}
          disabled={!canRedo}
          title="Redo (Shift + Cmd or Ctrl + Z)"
          className={BTN}
        >
          <Redo2 size={12} />
        </button>
        <button onClick={() => zoomIn()} title="Zoom in" className={BTN}>
          <Plus size={12} />
        </button>
        <button onClick={() => zoomOut()} title="Zoom out" className={BTN}>
          <Minus size={12} />
        </button>
        <button onClick={() => fitView({ padding: 0.3 })} title="Fit view" className={BTN}>
          <Maximize2 size={12} />
        </button>
        <button
          onClick={onRelayout}
          title="Tidy layout: arrange nodes by argument structure"
          className={BTN}
        >
          <Wand2 size={12} />
        </button>
        <button
          onClick={onToggleBalance}
          title="Balance view: drag evidence into a claim's support or oppose zone"
          className={`${BTN} ${balanceMode ? "bg-primary/15 text-primary" : ""}`}
        >
          <Scale size={12} />
        </button>
        <ExportMenu
          corpusId={corpusId}
          corpusName={corpusName}
          wrapperRef={wrapperRef}
          buttonClass={BTN}
        />
        <CanvasSettingsMenu buttonClass={BTN} />
        <button
          onClick={() => clear(corpusId)}
          title="Clear canvas. Undo brings it back until you reload."
          className={`${BTN} hover:text-destructive`}
        >
          <Trash2 size={12} />
        </button>
      </div>
    </>
  );
}
