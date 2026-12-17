import { useReactFlow } from "@xyflow/react";
import { Maximize2, Minus, Plus, Scale, Trash2, Wand2 } from "lucide-react";
import { AddNodeMenu } from "./AddNodeMenu";
import { CanvasSettingsMenu } from "./CanvasSettingsMenu";
import { ExportMenu } from "./ExportMenu";

const BTN =
  "flex h-6 w-6 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";

export function CanvasControls({
  corpusId,
  corpusName,
  onClear,
  onRelayout,
  balanceMode,
  onToggleBalance,
  wrapperRef,
}: {
  corpusId: string;
  corpusName: string;
  onClear: () => void;
  onRelayout: () => void;
  balanceMode: boolean;
  onToggleBalance: () => void;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();

  function confirmClear() {
    if (window.confirm("Clear the workspace? Its claims, themes, results and log will be lost.")) {
      onClear();
    }
  }

  return (
    <div className="pointer-events-auto flex shrink-0 divide-x divide-border overflow-hidden rounded-md border border-border bg-card/95 shadow-sm backdrop-blur">
      <AddNodeMenu corpusId={corpusId} buttonClass={BTN} />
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
        title="Tidy layout — arrange nodes by argument structure"
        className={BTN}
      >
        <Wand2 size={12} />
      </button>
      <button
        onClick={onToggleBalance}
        title="Balance view — drag evidence into a claim's support or oppose zone"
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
        onClick={confirmClear}
        title="Clear canvas"
        className={`${BTN} hover:text-destructive`}
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}
