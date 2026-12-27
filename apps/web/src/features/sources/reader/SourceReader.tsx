import type { ReactNode } from "react";
import { useDocumentReader } from "@/features/corpus/api";
import { DocumentView } from "./DocumentView";

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center px-6 text-center">
      <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

function LoadingText() {
  return (
    <div className="mx-auto w-full max-w-[42rem] space-y-3 px-4 py-10">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="h-3.5 animate-pulse rounded bg-muted"
          style={{ width: `${96 - i * 7}%` }}
        />
      ))}
    </div>
  );
}

interface Props {
  corpusId: string;
  documentId: string | null;
}

export function SourceReader({ corpusId, documentId }: Props) {
  const { data, isLoading } = useDocumentReader(documentId);

  if (!documentId) return <Notice>Select a document to read it.</Notice>;
  if (isLoading) return <LoadingText />;
  if (!data) return <Notice>This document could not be loaded.</Notice>;
  if (data.elements.length === 0)
    return <Notice>The text appears here after the first extraction.</Notice>;
  return <DocumentView corpusId={corpusId} reader={data} />;
}
