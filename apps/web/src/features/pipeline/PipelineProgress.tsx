import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Loader2, TriangleAlert } from "lucide-react";
import type { Document, PipelineRun } from "@/lib/types";
import {
  currentStageLabel,
  estimateRemaining,
  formatDuration,
  overallProgress,
  STAGE_LABELS,
  type StageActivity,
} from "./activity";
import { usePipelineActivity } from "./stream";

interface Props {
  run: PipelineRun | null | undefined;
  documents: Document[];
  documentCount: number;
}

function useElapsed(startedAt: string | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!startedAt) return 0;
  return Math.max(now - new Date(startedAt).getTime(), 0);
}

function useMonotonic(value: number, resetKey: string): number {
  const last = useRef({ key: resetKey, value: 0 });
  if (last.current.key !== resetKey) last.current = { key: resetKey, value: 0 };
  last.current.value = Math.max(last.current.value, value);
  return last.current.value;
}

function ActivityRow({ entry, name }: { entry: StageActivity; name: string }) {
  const fraction = entry.total > 0 ? Math.min(entry.done / entry.total, 1) : 0;
  return (
    <div className="space-y-0.5">
      <div className="flex items-baseline gap-1.5">
        <span className="truncate text-[10px] font-medium text-foreground">{name}</span>
        <span className="shrink-0 text-[9.5px] text-muted-foreground">
          {STAGE_LABELS[entry.stage] ?? entry.stage}
        </span>
        {entry.total > 1 && (
          <span className="ml-auto shrink-0 tabular-nums text-[9.5px] text-muted-foreground">
            {entry.done}/{entry.total}
          </span>
        )}
      </div>
      {entry.total > 1 && (
        <div className="h-[2px] w-full overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-primary/60"
            style={{ width: `${fraction * 100}%` }}
          />
        </div>
      )}
      {entry.detail && (
        <p className="truncate font-mono text-[9.5px] leading-relaxed text-muted-foreground/80">
          {entry.detail}
        </p>
      )}
    </div>
  );
}

export function PipelineProgress({ run, documents, documentCount }: Props) {
  const [open, setOpen] = useState(false);
  const activity = usePipelineActivity(run?.id ?? null);
  const elapsed = useElapsed(run?.started_at);
  const logRef = useRef<HTMLDivElement>(null);

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of documents) map.set(doc.id, doc.title || doc.filename);
    return map;
  }, [documents]);

  const stalled = Boolean(run?.stalled);
  const progress = useMonotonic(overallProgress(run, activity), run?.id ?? "");
  const stageLabel = currentStageLabel(run, activity);
  const total = activity.total ?? run?.total_documents ?? documentCount;
  const processed = activity.processed ?? run?.processed_documents ?? 0;
  const remaining = estimateRemaining(elapsed, progress);

  useEffect(() => {
    if (!open || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [open, activity.log.length]);

  const documentName = (id: string | null) => (id ? (names.get(id) ?? "Document") : "Corpus");

  return (
    <div className="shrink-0 border-b bg-card">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={open ? "Hide extraction detail" : "Show extraction detail"}
        className="w-full px-3 py-2 text-left transition-colors hover:bg-accent/40"
      >
        <div className="flex items-center gap-1.5">
          {stalled ? (
            <TriangleAlert size={11} className="shrink-0 text-destructive" />
          ) : (
            <Loader2 size={11} className="shrink-0 animate-spin text-primary" />
          )}
          <span
            className={`truncate text-[11px] font-medium ${stalled ? "text-destructive" : "text-foreground"}`}
          >
            {stalled ? "Extraction stalled" : stageLabel}
          </span>
          <span className="ml-auto shrink-0 tabular-nums text-[10px] text-muted-foreground">
            {processed}/{total}
          </span>
          <ChevronDown
            size={12}
            className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          />
        </div>
        <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-muted">
          <span
            className={`block h-full rounded-full transition-[width] duration-700 ease-out ${stalled ? "bg-destructive/50" : "bg-primary"}`}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <div className="mt-1 flex items-baseline justify-between text-[9.5px] text-muted-foreground/70">
          <span className="tabular-nums">{formatDuration(elapsed)} elapsed</span>
          {!stalled && remaining && <span className="tabular-nums">≈{remaining} left</span>}
        </div>
      </button>

      {open && (
        <div className="border-t bg-muted/20 px-3 py-2">
          {activity.failure && (
            <p className="mb-2 flex items-start gap-1 text-[10px] leading-snug text-destructive">
              <TriangleAlert size={10} className="mt-0.5 shrink-0" />
              {activity.failure}
            </p>
          )}

          {stalled ? (
            <p className="text-[10px] leading-snug text-muted-foreground">
              No progress reported for a while. The worker may have stopped — check that
              <span className="font-mono"> make dev-worker </span>
              is running, then extract again.
            </p>
          ) : activity.active.length === 0 ? (
            <p className="text-[10px] text-muted-foreground/70">Waiting for the next step…</p>
          ) : (
            <div className="space-y-2">
              {activity.active.map((entry) => (
                <ActivityRow key={entry.key} entry={entry} name={documentName(entry.documentId)} />
              ))}
            </div>
          )}

          {activity.log.length > 0 && (
            <div
              ref={logRef}
              className="gw-scroll mt-2 max-h-32 overflow-y-auto border-t pt-2 font-mono text-[9.5px] leading-relaxed text-muted-foreground/80"
            >
              {activity.log.map((entry) => (
                <div key={entry.id} className="flex items-baseline gap-1.5">
                  <span className="max-w-[38%] shrink-0 truncate text-muted-foreground/60">
                    {documentName(entry.documentId)}
                  </span>
                  <span className="truncate">
                    {STAGE_LABELS[entry.stage] ?? entry.stage} · {entry.summary}
                  </span>
                  <span className="ml-auto shrink-0 tabular-nums text-muted-foreground/50">
                    {formatDuration(entry.elapsedMs)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
