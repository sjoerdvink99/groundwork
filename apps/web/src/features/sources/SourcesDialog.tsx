import { useState } from "react";
import { Crosshair, X } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { useCorpus, useDocuments, useUpdateCorpusContext } from "@/features/corpus/api";
import { isRunActive, useLatestPipelineRun, useTriggerPipeline } from "@/features/pipeline/api";
import { ExtractionReport } from "@/features/pipeline/ExtractionReport";
import { PipelineProgress } from "@/features/pipeline/PipelineProgress";
import { ModelControl } from "@/features/settings/ModelControl";
import type { CorpusContext } from "@/lib/types";
import { DocumentList } from "./DocumentList";
import { DropZone } from "./DropZone";
import { ExtractButton } from "./ExtractButton";
import { ExtractionFocusDialog } from "./ExtractionFocusDialog";
import { SourceReader } from "./reader/SourceReader";
import type { DocumentUploads } from "./useDocumentUploads";

const HEADER_BUTTON =
  "relative flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
const NOTICE = "px-2 py-6 text-center text-[11px] leading-relaxed";

interface Props {
  corpusId: string;
  uploads: DocumentUploads;
  onClose: () => void;
}

export function SourcesDialog({ corpusId, uploads, onClose }: Props) {
  const { data: documents = [], isLoading, isError } = useDocuments(corpusId);
  const { data: corpus } = useCorpus(corpusId);
  const { data: run } = useLatestPipelineRun(corpusId);
  const trigger = useTriggerPipeline(corpusId);
  const updateContext = useUpdateCorpusContext(corpusId);

  const [chosenId, setChosenId] = useState<string | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);

  const selected = documents.find((d) => d.id === chosenId) ?? documents[0];
  const running = isRunActive(run) && !run?.stalled;
  const busy = trigger.isPending || running;

  async function saveFocus(context: CorpusContext | null, rerun: boolean) {
    await updateContext.mutateAsync(context);
    setFocusOpen(false);
    if (rerun) trigger.mutate();
  }

  function documentList() {
    if (isLoading)
      return (
        <div className="space-y-px">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-11 animate-pulse rounded-md bg-muted/60" />
          ))}
        </div>
      );
    if (isError)
      return <p className={`${NOTICE} text-destructive`}>Documents could not be loaded.</p>;
    if (documents.length === 0)
      return (
        <p className={`${NOTICE} text-muted-foreground/70`}>
          No documents yet. Upload above to begin.
        </p>
      );
    return (
      <DocumentList
        documents={documents}
        corpusId={corpusId}
        selectedId={selected?.id ?? null}
        onSelect={setChosenId}
      />
    );
  }

  return (
    <Dialog label="Sources" className="h-[84vh] max-w-6xl" onClose={onClose}>
      <header className="flex h-12 shrink-0 items-center gap-2 border-b pl-5 pr-3">
        <h2 className="text-sm font-semibold">Sources</h2>
        <span className="truncate text-xs text-muted-foreground">{corpus?.name}</span>
        <div className="ml-auto flex items-center gap-1">
          <ModelControl
            slot="extraction"
            buttonClass={HEADER_BUTTON}
            align="right"
            estimateCorpusId={corpusId}
          />
          <button
            type="button"
            onClick={() => setFocusOpen(true)}
            title="Tell the extractor what matters to you"
            aria-label="Extraction focus"
            className={HEADER_BUTTON}
          >
            <Crosshair size={13} />
            {corpus?.context?.extraction_focus && (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close sources"
            className={HEADER_BUTTON}
          >
            <X size={15} />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-80 shrink-0 flex-col border-r">
          {busy || run?.stalled ? (
            <PipelineProgress run={run} documents={documents} documentCount={documents.length} />
          ) : (
            <ExtractionReport run={run} />
          )}
          <div className="gw-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            <div className="space-y-2">
              <DropZone
                onFiles={uploads.upload}
                uploading={uploads.progress !== null}
                uploadProgress={uploads.progress}
              />
              {uploads.failed.length > 0 && (
                <p className="px-2 text-[10px] leading-relaxed text-destructive">
                  Could not upload {uploads.failed.join(", ")}.
                </p>
              )}
              {documents.length > 0 && (
                <ExtractButton
                  documentCount={documents.length}
                  hasArguments={(corpus?.argument_count ?? 0) > 0}
                  run={run}
                  running={running}
                  pending={trigger.isPending}
                  triggerError={trigger.error?.message ?? null}
                  onExtract={() => trigger.mutate()}
                />
              )}
            </div>
            {documentList()}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <SourceReader key={selected?.id} corpusId={corpusId} documentId={selected?.id ?? null} />
        </div>
      </div>

      {focusOpen && (
        <ExtractionFocusDialog
          context={corpus?.context ?? null}
          canRerun={documents.length > 0 && !busy}
          isPending={updateContext.isPending || trigger.isPending}
          onSave={saveFocus}
          onClose={() => setFocusOpen(false)}
        />
      )}
    </Dialog>
  );
}
