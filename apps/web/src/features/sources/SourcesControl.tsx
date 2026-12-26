import { FileText, Loader2, TriangleAlert } from "lucide-react";
import { EMPTY_ACTIVITY, overallProgress } from "@/features/pipeline/activity";
import { isRunActive, useLatestPipelineRun } from "@/features/pipeline/api";
import { useUIStore } from "@/stores/ui-store";
import { SourcesDialog } from "./SourcesDialog";
import { useDocumentUploads } from "./useDocumentUploads";

interface Props {
  corpusId: string;
  documentCount: number;
}

export function SourcesControl({ corpusId, documentCount }: Props) {
  const open = useUIStore((s) => s.sourcesOpen);
  const setOpen = useUIStore((s) => s.setSourcesOpen);
  const uploads = useDocumentUploads(corpusId);
  const { data: run } = useLatestPipelineRun(corpusId);

  const stopped = run?.stage === "failed" || Boolean(run?.stalled);
  const extracting = isRunActive(run) && !stopped;
  const percent = Math.round(overallProgress(run, EMPTY_ACTIVITY) * 100);

  function status(): string | null {
    if (uploads.progress) return `Uploading ${uploads.progress.done}/${uploads.progress.total}`;
    if (extracting) return `Extracting ${percent}%`;
    if (stopped) return "Extraction stopped";
    return null;
  }

  function icon() {
    if (uploads.progress || extracting)
      return <Loader2 size={12} className="shrink-0 animate-spin text-primary" />;
    if (stopped) return <TriangleAlert size={12} className="shrink-0 text-destructive" />;
    return <FileText size={12} className="shrink-0" />;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Read, add, and extract source documents"
        aria-haspopup="dialog"
        className="flex h-7 items-center gap-1.5 rounded-md border border-border px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        {icon()}
        <span className="tabular-nums">
          {status() ?? `${documentCount} ${documentCount === 1 ? "document" : "documents"}`}
        </span>
      </button>
      {open && (
        <SourcesDialog corpusId={corpusId} uploads={uploads} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
