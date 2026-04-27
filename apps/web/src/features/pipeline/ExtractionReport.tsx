import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { PipelineRun } from "@/lib/types";
import { formatDuration } from "./activity";
import { buildReport, hasReport } from "./report";

export function ExtractionReport({ run }: { run: PipelineRun | null | undefined }) {
  const [open, setOpen] = useState(false);

  if (!run || run.stage !== "completed" || !hasReport(run.metrics)) return null;

  const lines = buildReport(run.metrics);
  if (lines.length === 0) return null;

  const elapsed = run.completed_at
    ? new Date(run.completed_at).getTime() - new Date(run.started_at).getTime()
    : 0;

  return (
    <div className="shrink-0 border-b bg-card">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={open ? "Hide extraction report" : "Show extraction report"}
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left transition-colors hover:bg-accent/40"
      >
        <span className="truncate text-[11px] font-medium text-foreground">Extraction report</span>
        {elapsed > 0 && (
          <span className="shrink-0 text-[9.5px] text-muted-foreground">
            {formatDuration(elapsed)}
          </span>
        )}
        <ChevronDown
          size={12}
          className={`ml-auto shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <dl className="space-y-1 border-t bg-muted/20 px-3 py-2">
          {lines.map((line) => (
            <div key={line.label} className="flex items-baseline gap-2">
              <dt className="shrink-0 text-[10px] text-muted-foreground">{line.label}</dt>
              <dd className="ml-auto shrink-0 text-right">
                <span className="tabular-nums text-[10px] font-medium text-foreground">
                  {line.value}
                </span>
                {line.hint && (
                  <span className="block text-[9px] text-muted-foreground/70">{line.hint}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
