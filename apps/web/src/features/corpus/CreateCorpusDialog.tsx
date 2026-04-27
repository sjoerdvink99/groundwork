import { useState } from "react";
import { X } from "lucide-react";
import type { Corpus, CorpusContext } from "@/lib/types";
import { useCreateCorpus } from "./api";
import { CorpusContextSheet } from "./CorpusContextSheet";

interface Props {
  onClose: () => void;
  onCreated: (corpus: Corpus) => void;
}

function useCasePillLabel(context: CorpusContext | null) {
  if (!context?.use_case) return "Optional — improves extraction quality";
  return context.use_case.charAt(0).toUpperCase() + context.use_case.slice(1);
}

export function CreateCorpusDialog({ onClose, onCreated }: Props) {
  const createMutation = useCreateCorpus();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [pendingContext, setPendingContext] = useState<CorpusContext | null>(null);
  const [showContextSheet, setShowContextSheet] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const corpus = await createMutation.mutateAsync({
      name,
      description,
      tags: [],
      context: pendingContext,
    });
    onCreated(corpus);
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/30"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md overflow-hidden rounded-xl border bg-card shadow-2xl"
        >
          <div className="flex items-center justify-between border-b px-6 py-4">
            <h2 className="text-sm font-semibold">New project</h2>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent"
            >
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleCreate} className="space-y-4 p-6">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/50"
                placeholder="e.g., Climate Attribution Papers 2020–2024"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="w-full resize-none rounded-lg border bg-background px-3 py-2 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/50"
                placeholder="Optional description…"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-3">
              <div>
                <p className="text-sm font-medium">Analysis context</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {useCasePillLabel(pendingContext)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowContextSheet(true)}
                className="shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
              >
                {pendingContext ? "Edit" : "Configure"}
              </button>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={!name.trim() || createMutation.isPending}
                className="flex-1 rounded-lg bg-primary py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {createMutation.isPending ? "Creating…" : "Create project"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border px-4 py-2 text-sm font-medium transition-colors hover:bg-accent"
              >
                Cancel
              </button>
            </div>
            {createMutation.isError && (
              <p className="text-xs text-destructive">
                Failed to create project. Please try again.
              </p>
            )}
          </form>
        </div>
      </div>

      {showContextSheet && (
        <CorpusContextSheet
          initialContext={pendingContext}
          onSave={(context) => {
            setPendingContext(context);
            setShowContextSheet(false);
          }}
          onClose={() => setShowContextSheet(false)}
        />
      )}
    </>
  );
}
