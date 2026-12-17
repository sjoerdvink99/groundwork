import { useCallback, useEffect, useRef, useState } from "react";
import { PanelLeftOpen, X } from "lucide-react";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { TopNav } from "@/components/TopNav";
import { SourcesPanel } from "@/features/sources/SourcesPanel";
import { WorkspaceCanvas } from "@/features/workspace/WorkspaceCanvas";
import { EmptyWorkspace } from "@/features/workspace/EmptyWorkspace";
import { ProjectionView } from "@/features/projection-view/ProjectionView";
import { ArgumentDetailView } from "@/features/argument-detail/ArgumentDetailView";
import { ToulminDocsDialog } from "@/features/corpus/ToulminDocsDialog";
import { ResizeHandle } from "@/components/ResizeHandle";
import { ErrorBoundary } from "@/components/ErrorBoundary";

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

interface Props {
  corpusId: string | null;
}

export function Workbench({ corpusId }: Props) {
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const openArgumentId = useArgumentDetailStore((s) => s.argumentId);
  const closeDetail = useArgumentDetailStore((s) => s.close);

  const [sourcesWidth, setSourcesWidth] = useState(300);
  const [sourcesCollapsed, setSourcesCollapsed] = useState(false);
  const [substrateWidth, setSubstrateWidth] = useState(560);
  const [docsOpen, setDocsOpen] = useState(false);

  useEffect(() => {
    clearSelection();
    closeDetail();
  }, [corpusId, clearSelection, closeDetail]);

  const detailRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!openArgumentId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closeDetail();
    }
    function onPointerDown(e: PointerEvent) {
      if (detailRef.current && !detailRef.current.contains(e.target as Node)) closeDetail();
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [openArgumentId, closeDetail]);

  const onSourcesDelta = useCallback(
    (delta: number) => setSourcesWidth((w) => clamp(w + delta, 240, 460)),
    [],
  );

  const onSubstrateDelta = useCallback(
    (delta: number) => setSubstrateWidth((w) => clamp(w + delta, 380, 860)),
    [],
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopNav corpusId={corpusId} onOpenDocs={() => setDocsOpen(true)} />

      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {sourcesCollapsed ? (
          <button
            onClick={() => setSourcesCollapsed(false)}
            title="Expand sources panel"
            className="group flex w-[45px] shrink-0 flex-col items-center gap-2 border-r bg-card pt-3 text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground"
          >
            <PanelLeftOpen size={15} />
            <span
              className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70 group-hover:text-foreground"
              style={{ writingMode: "vertical-rl" }}
            >
              Sources
            </span>
          </button>
        ) : (
          <>
            <div className="flex shrink-0 flex-col border-r" style={{ width: sourcesWidth }}>
              <SourcesPanel
                key={corpusId}
                corpusId={corpusId}
                onCollapse={() => setSourcesCollapsed(true)}
              />
            </div>
            <ResizeHandle onDelta={onSourcesDelta} />
          </>
        )}

        <div className="flex shrink-0 flex-col border-r" style={{ width: substrateWidth }}>
          <ErrorBoundary>
            <ProjectionView key={corpusId} corpusId={corpusId} />
          </ErrorBoundary>
        </div>
        <ResizeHandle onDelta={onSubstrateDelta} />

        <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {corpusId ? <WorkspaceCanvas key={corpusId} corpusId={corpusId} /> : <EmptyWorkspace />}
        </div>

        {openArgumentId && (
          <aside
            ref={detailRef}
            className="gw-slide-in-left absolute inset-y-0 left-0 z-30 flex w-[360px] flex-col border-r bg-card shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b px-4 py-3">
              <span className="text-xs font-semibold">Argument</span>
              <button
                onClick={closeDetail}
                className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent"
              >
                <X size={14} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <ArgumentDetailView argumentId={openArgumentId} />
            </div>
          </aside>
        )}
      </main>

      {docsOpen && <ToulminDocsDialog onClose={() => setDocsOpen(false)} />}
    </div>
  );
}
