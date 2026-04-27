import { Sparkles, TriangleAlert } from "lucide-react";
import type { PipelineRun } from "@/lib/types";

interface Props {
  documentCount: number;
  hasArguments: boolean;
  run: PipelineRun | null | undefined;
  running: boolean;
  pending: boolean;
  triggerError: string | null;
  onExtract: () => void;
}

export function ExtractButton({
  documentCount,
  hasArguments,
  run,
  running,
  pending,
  triggerError,
  onExtract,
}: Props) {
  const message = triggerError ?? (run?.stage === "failed" ? run.error_message : null);

  if (running || pending) return null;

  return (
    <div className="space-y-1">
      <button
        onClick={onExtract}
        disabled={documentCount === 0}
        title={
          hasArguments
            ? "Run extraction again over every document in this project"
            : "Find Toulmin argument structures in these documents"
        }
        className="flex w-full items-center justify-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-primary/20 disabled:cursor-default disabled:opacity-40"
      >
        <Sparkles size={12} className="text-primary" />
        {hasArguments ? "Re-extract arguments" : "Extract arguments"}
      </button>
      {(message || run?.stage === "failed") && (
        <p className="flex items-start gap-1 px-0.5 text-[10px] leading-snug text-destructive">
          <TriangleAlert size={10} className="mt-0.5 shrink-0" />
          {message || "Extraction failed."}
        </p>
      )}
    </div>
  );
}
