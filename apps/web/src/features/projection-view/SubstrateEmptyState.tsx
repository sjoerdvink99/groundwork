import { FileUp, Loader2, Sparkles, TriangleAlert } from "lucide-react";
import type { PipelineRun } from "@/lib/types";

interface Props {
  documentCount: number;
  run: PipelineRun | null | undefined;
  running: boolean;
}

function Shell({
  icon,
  title,
  detail,
  tone = "muted",
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  tone?: "muted" | "destructive";
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-8 text-center">
      <span
        className={tone === "destructive" ? "text-destructive" : "text-muted-foreground/50"}
        aria-hidden
      >
        {icon}
      </span>
      <p
        className={`text-sm font-medium ${
          tone === "destructive" ? "text-destructive" : "text-foreground/80"
        }`}
      >
        {title}
      </p>
      <p className="max-w-[280px] text-xs leading-relaxed text-muted-foreground">{detail}</p>
    </div>
  );
}

export function SubstrateEmptyState({ documentCount, run, running }: Props) {
  if (documentCount === 0) {
    return (
      <Shell
        icon={<FileUp size={22} />}
        title="No sources yet"
        detail="Upload PDFs or Word documents in the Sources panel on the left. The spaces fill once their arguments are extracted."
      />
    );
  }

  if (running) {
    const processed = run?.processed_documents ?? 0;
    const total = run?.total_documents ?? documentCount;
    return (
      <Shell
        icon={<Loader2 size={22} className="animate-spin" />}
        title="Extracting arguments…"
        detail={`${processed} of ${total} document${total === 1 ? "" : "s"} processed. The spaces fill in as soon as this finishes.`}
      />
    );
  }

  if (run?.stage === "failed") {
    return (
      <Shell
        tone="destructive"
        icon={<TriangleAlert size={22} />}
        title="Extraction failed"
        detail={run.error_message || "Try running extraction again from the Sources panel."}
      />
    );
  }

  return (
    <Shell
      icon={<Sparkles size={22} />}
      title={`${documentCount} document${documentCount === 1 ? "" : "s"} ready`}
      detail="Press “Extract arguments” in the Sources panel to find the Toulmin structures in them."
    />
  );
}
