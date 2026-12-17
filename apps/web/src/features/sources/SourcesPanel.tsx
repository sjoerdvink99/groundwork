import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Crosshair, PanelLeftClose } from "lucide-react";
import {
  useDocuments,
  useUploadDocument,
  useCorpus,
  useUpdateCorpusContext,
} from "@/features/corpus/api";
import { isRunActive, useLatestPipelineRun, useTriggerPipeline } from "@/features/pipeline/api";
import { ExtractionReport } from "@/features/pipeline/ExtractionReport";
import { PipelineProgress } from "@/features/pipeline/PipelineProgress";
import { ModelControl } from "@/features/settings/ModelControl";
import { PANEL_TITLE_CLASS } from "@/lib/constants";
import type { CorpusContext } from "@/lib/types";
import { ExtractionFocusDialog } from "./ExtractionFocusDialog";
import { DropZone } from "./DropZone";
import { ExtractButton } from "./ExtractButton";
import { DocumentList } from "./DocumentList";
import { SourceReader } from "./SourceReader";

interface Props {
  corpusId: string | null;
  onCollapse?: () => void;
}

export function SourcesPanel({ corpusId, onCollapse }: Props) {
  const { data: documents, isLoading, isError } = useDocuments(corpusId ?? "");
  const { data: corpus } = useCorpus(corpusId ?? "");
  const uploadMutation = useUploadDocument(corpusId ?? "");
  const triggerMutation = useTriggerPipeline(corpusId ?? "");
  const updateContext = useUpdateCorpusContext(corpusId ?? "");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [failedUploads, setFailedUploads] = useState<string[]>([]);
  const [readerOpen, setReaderOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const { data: run } = useLatestPipelineRun(corpusId ?? "");
  const isRunning = isRunActive(run) && !run?.stalled;

  useEffect(() => {
    if (!documents || documents.length === 0) return;
    if (selectedId && documents.some((d) => d.id === selectedId)) return;
    setSelectedId(documents[0].id);
  }, [documents, selectedId]);

  const handleFiles = useCallback(
    async (files: File[]) => {
      setUploadProgress({ done: 0, total: files.length });
      setFailedUploads([]);
      for (const [index, file] of files.entries()) {
        try {
          await uploadMutation.mutateAsync(file);
        } catch {
          setFailedUploads((failed) => [...failed, file.name]);
        }
        setUploadProgress({ done: index + 1, total: files.length });
      }
      setUploadProgress(null);
    },
    [uploadMutation],
  );

  const handleExtract = useCallback(() => {
    triggerMutation.mutate();
  }, [triggerMutation]);

  const handleFocusSave = useCallback(
    async (context: CorpusContext | null, rerun: boolean) => {
      await updateContext.mutateAsync(context);
      setSettingsOpen(false);
      if (rerun) triggerMutation.mutate();
    },
    [updateContext, triggerMutation],
  );

  const count = documents?.length ?? 0;
  const pipelineBusy = triggerMutation.isPending || isRunning;

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3">
        <span className={PANEL_TITLE_CLASS}>Sources</span>
        <span className="text-[10px] tabular-nums text-muted-foreground/60">{count}</span>
        <div className="ml-auto flex items-center gap-1">
          {corpusId && (
            <ModelControl
              slot="extraction"
              buttonClass="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              estimateCorpusId={corpusId}
            />
          )}
          {corpusId && (
            <button
              onClick={() => setSettingsOpen(true)}
              title="Extraction focus — tell the extractor what matters to you"
              className="relative flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Crosshair size={13} />
              {corpus?.context?.extraction_focus && (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />
              )}
            </button>
          )}
          {onCollapse && (
            <button
              onClick={onCollapse}
              title="Collapse sources panel"
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <PanelLeftClose size={13} />
            </button>
          )}
        </div>
      </div>

      {corpusId && (pipelineBusy || run?.stalled) && (
        <PipelineProgress run={run} documents={documents ?? []} documentCount={count} />
      )}

      {corpusId && !pipelineBusy && !run?.stalled && <ExtractionReport run={run} />}

      <div className="gw-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {!corpusId ? (
          <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-muted-foreground/70">
            Select or create a project to add sources.
          </p>
        ) : (
          <>
            <div className="mb-3 space-y-2">
              <DropZone
                onFiles={handleFiles}
                uploading={uploadMutation.isPending}
                uploadProgress={uploadProgress}
              />
              {failedUploads.length > 0 && (
                <p className="px-2 text-[10px] leading-relaxed text-destructive">
                  Could not upload {failedUploads.join(", ")}.
                </p>
              )}
              {count > 0 && (
                <ExtractButton
                  documentCount={count}
                  hasArguments={(corpus?.argument_count ?? 0) > 0}
                  run={run}
                  running={isRunning}
                  pending={triggerMutation.isPending}
                  triggerError={triggerMutation.error?.message ?? null}
                  onExtract={handleExtract}
                />
              )}
            </div>
            {isLoading ? (
              <div className="space-y-px">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-11 animate-pulse rounded-md bg-muted/60" />
                ))}
              </div>
            ) : isError ? (
              <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-destructive">
                Documents could not be loaded.
              </p>
            ) : count === 0 ? (
              <p className="px-2 py-6 text-center text-[11px] leading-relaxed text-muted-foreground/70">
                No documents yet. Upload above to begin.
              </p>
            ) : (
              <DocumentList
                documents={documents ?? []}
                corpusId={corpusId}
                selectedId={selectedId}
                onSelect={(id) => {
                  setSelectedId(id);
                  setReaderOpen(true);
                }}
              />
            )}
          </>
        )}
      </div>

      {corpusId && (
        <button
          onClick={() => setReaderOpen((v) => !v)}
          className="flex h-8 shrink-0 items-center gap-2 border-t px-3 transition-colors hover:bg-accent/40"
        >
          <span className={PANEL_TITLE_CLASS}>Reader</span>
          <ChevronDown
            size={13}
            className={`ml-auto text-muted-foreground transition-transform ${readerOpen ? "" : "rotate-180"}`}
          />
        </button>
      )}
      {readerOpen && corpusId && (
        <div className="min-h-0 shrink-0 basis-[45%] border-t">
          <SourceReader corpusId={corpusId} documentId={selectedId} />
        </div>
      )}

      {settingsOpen && corpusId && (
        <ExtractionFocusDialog
          context={corpus?.context ?? null}
          canRerun={count > 0 && !pipelineBusy}
          isPending={updateContext.isPending || triggerMutation.isPending}
          onSave={handleFocusSave}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
