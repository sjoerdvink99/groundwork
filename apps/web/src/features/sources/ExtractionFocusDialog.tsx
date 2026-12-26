import { useState } from "react";
import { Crosshair, X } from "lucide-react";
import type { CorpusContext } from "@/lib/types";

const FOCUS_MAX = 600;

function withFocus(context: CorpusContext | null, focus: string | null): CorpusContext | null {
  const next: CorpusContext = {
    use_case: context?.use_case ?? null,
    role: context?.role ?? null,
    domain: context?.domain ?? null,
    custom_instructions: context?.custom_instructions ?? null,
    extraction_focus: focus,
  };
  const empty =
    !next.use_case &&
    !next.role &&
    !next.domain &&
    !next.custom_instructions &&
    !next.extraction_focus;
  return empty ? null : next;
}

interface Props {
  context: CorpusContext | null;
  canRerun: boolean;
  isPending: boolean;
  onSave: (context: CorpusContext | null, rerun: boolean) => void;
  onClose: () => void;
}

export function ExtractionFocusDialog({ context, canRerun, isPending, onSave, onClose }: Props) {
  const [focus, setFocus] = useState(context?.extraction_focus ?? "");

  function save(rerun: boolean) {
    onSave(withFocus(context, focus.trim() || null), rerun);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gw-fade-up flex w-full max-w-lg flex-col rounded-xl border bg-card shadow-2xl">
        <div className="flex shrink-0 items-start justify-between border-b px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10">
              <Crosshair size={14} className="text-primary" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Extraction focus</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tell the extractor what matters to you. It gives priority to arguments that bear on
                these interests.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent"
          >
            <X size={15} />
          </button>
        </div>

        <div className="space-y-2 px-5 py-4">
          <textarea
            autoFocus
            value={focus}
            onChange={(e) => setFocus(e.target.value.slice(0, FOCUS_MAX))}
            rows={5}
            placeholder={
              "e.g. drivers of coral bleaching and their relative importance; " +
              "effectiveness of proposed interventions; disagreements between research groups"
            }
            className="w-full resize-none rounded-md border bg-background px-3 py-2 text-sm leading-relaxed placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <div className="flex items-center justify-between">
            <p className="text-[10px] text-muted-foreground">
              Applies to future pipeline runs; already-extracted arguments are unchanged.
            </p>
            <p className="text-[10px] tabular-nums text-muted-foreground">
              {focus.length} / {FOCUS_MAX}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border px-3.5 py-1.5 text-sm font-medium hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => save(false)}
            disabled={isPending}
            className="rounded-md border border-primary/40 px-3.5 py-1.5 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
          >
            Save
          </button>
          {canRerun && (
            <button
              type="button"
              onClick={() => save(true)}
              disabled={isPending}
              className="rounded-md bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? "Saving…" : "Save & re-run extraction"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
