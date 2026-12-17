import { useEffect, useRef, useState } from "react";
import { Clock, Trash2 } from "lucide-react";
import type { Document } from "@/lib/types";
import { useDeleteDocument } from "@/features/corpus/api";
import { useSelectionStore } from "@/stores/selection-store";
import { CoverageBar } from "./CoverageBar";
import { documentMeta } from "./document-meta";

function fileKind(filename: string): string {
  return filename.split(".").pop()?.toUpperCase() ?? "";
}

function RetractionBadge({ status }: { status: Document["retraction_status"] }) {
  if (status === "active") return null;
  const styles: Record<string, string> = {
    retracted: "bg-destructive/10 text-destructive",
    corrected: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
    expression_of_concern: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  };
  const labels: Record<string, string> = {
    retracted: "Retracted",
    corrected: "Corrected",
    expression_of_concern: "Concern",
  };
  return (
    <span
      className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold ${styles[status] ?? ""}`}
    >
      {labels[status] ?? status}
    </span>
  );
}

function formatAuthors(authors: string[]): string {
  if (authors.length === 0) return "";
  if (authors.length <= 2) return authors.join(", ");
  return `${authors[0]} et al.`;
}

function DocumentRow({
  doc,
  corpusId,
  selected,
  onSelect,
}: {
  doc: Document;
  corpusId: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const deleteMutation = useDeleteDocument(corpusId);
  const setHoveredDocument = useSelectionStore((s) => s.setHoveredDocument);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const { hoveredDocumentId } = useSelectionStore.getState();
      if (hoveredDocumentId === doc.id) setHoveredDocument(null);
    },
    [doc.id, setHoveredDocument],
  );

  function handleMouseEnter() {
    timerRef.current = setTimeout(() => setHoveredDocument(doc.id), 2000);
  }

  function handleMouseLeave() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHoveredDocument(null);
  }

  const displayName = doc.title.trim() || doc.filename;
  const metaParts = [
    fileKind(doc.filename),
    doc.year?.toString(),
    formatAuthors(doc.authors),
  ].filter(Boolean);

  function handleDeleteClick() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    deleteMutation.mutate(doc.id);
  }

  return (
    <div
      onClick={onSelect}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`group flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 transition-colors ${
        selected ? "bg-accent" : "hover:bg-accent/40"
      }`}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1">
          <p className="min-w-0 text-xs font-medium leading-tight break-words">{displayName}</p>
          <RetractionBadge status={doc.retraction_status} />
        </div>
        {metaParts.length > 0 && (
          <p className="truncate text-[10px] tracking-wide text-muted-foreground">
            {metaParts.join(" · ")}
          </p>
        )}
        {doc.sentence_count > 0 ? (
          <p className="flex flex-wrap gap-x-1 text-[10px] leading-relaxed text-muted-foreground/70">
            {documentMeta(doc).map((part, i, all) => (
              <span key={part} className="whitespace-nowrap">
                {part}
                {i < all.length - 1 && " ·"}
              </span>
            ))}
          </p>
        ) : (
          <p className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
            <Clock size={10} /> Pending processing
          </p>
        )}
        <CoverageBar spans={doc.argument_spans} />
        {deleteMutation.isError && (
          <p className="text-[10px] text-destructive">
            Could not delete: {deleteMutation.error.message}
          </p>
        )}
      </div>
      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
        {confirming ? (
          <div className="flex items-center gap-1">
            <button
              onClick={handleDeleteClick}
              disabled={deleteMutation.isPending}
              className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-medium text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
            >
              {deleteMutation.isPending ? "…" : "Delete"}
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="rounded border px-1.5 py-0.5 text-[10px] font-medium hover:bg-accent"
            >
              No
            </button>
          </div>
        ) : (
          <button
            onClick={handleDeleteClick}
            className="rounded p-1 text-muted-foreground/60 opacity-0 transition-all hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100"
            title="Remove document"
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

interface Props {
  documents: Document[];
  corpusId: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function DocumentList({ documents, corpusId, selectedId, onSelect }: Props) {
  return (
    <div className="space-y-px">
      {documents.map((doc) => (
        <DocumentRow
          key={doc.id}
          doc={doc}
          corpusId={corpusId}
          selected={doc.id === selectedId}
          onSelect={() => onSelect(doc.id)}
        />
      ))}
    </div>
  );
}
