import { useCallback, useState } from "react";
import { useUploadDocument } from "@/features/corpus/api";

export interface DocumentUploads {
  progress: { done: number; total: number } | null;
  failed: string[];
  upload: (files: File[]) => Promise<void>;
}

export function useDocumentUploads(corpusId: string): DocumentUploads {
  const { mutateAsync } = useUploadDocument(corpusId);
  const [progress, setProgress] = useState<DocumentUploads["progress"]>(null);
  const [failed, setFailed] = useState<string[]>([]);

  const upload = useCallback(
    async (files: File[]) => {
      setProgress({ done: 0, total: files.length });
      setFailed([]);
      for (const [index, file] of files.entries()) {
        try {
          await mutateAsync(file);
        } catch {
          setFailed((names) => [...names, file.name]);
        }
        setProgress({ done: index + 1, total: files.length });
      }
      setProgress(null);
    },
    [mutateAsync],
  );

  return { progress, failed, upload };
}
