import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Corpus,
  CorpusContext,
  Document,
  DocumentReader,
  Label,
  LabelRequest,
} from "@/lib/types";
import { BASE, fetchDelete, fetchJson } from "@/lib/fetch";

export function useCorpora() {
  return useQuery({
    queryKey: ["corpora"],
    queryFn: () => fetchJson<Corpus[]>(`${BASE}/corpora`),
  });
}

export function useCorpus(corpusId: string) {
  return useQuery({
    queryKey: ["corpora", corpusId],
    queryFn: () => fetchJson<Corpus>(`${BASE}/corpora/${corpusId}`),
    enabled: Boolean(corpusId),
  });
}

export function useCreateCorpus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      name: string;
      description: string;
      tags: string[];
      context?: CorpusContext | null;
    }) =>
      fetchJson<Corpus>(`${BASE}/corpora`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["corpora"] }),
  });
}

export function useUpdateCorpusContext(corpusId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (context: CorpusContext | null) =>
      fetchJson<Corpus>(`${BASE}/corpora/${corpusId}/context`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(context),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["corpora", corpusId] });
      qc.invalidateQueries({ queryKey: ["corpora"] });
    },
  });
}

export function useDocuments(corpusId: string) {
  return useQuery({
    queryKey: ["documents", corpusId],
    queryFn: () => fetchJson<Document[]>(`${BASE}/corpora/${corpusId}/documents`),
    enabled: Boolean(corpusId),
  });
}

export function useDocumentReader(documentId: string | null) {
  return useQuery({
    queryKey: ["document-reader", documentId],
    queryFn: () => fetchJson<DocumentReader>(`${BASE}/documents/${documentId}/reader`),
    enabled: Boolean(documentId),
  });
}

export function figureUrl(documentId: string, ordinal: number): string {
  return `${BASE}/documents/${documentId}/figures/${ordinal}`;
}

function useLabelChange<Input, Result>(
  corpusId: string,
  documentId: string,
  mutationFn: (input: Input) => Promise<Result>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all(
        [
          ["document-reader", documentId],
          ["argument-graph", corpusId],
          ["argument"],
          ["corpus-search", corpusId],
          ["documents", corpusId],
          ["substrate-locate", corpusId],
        ].map((queryKey) => qc.invalidateQueries({ queryKey })),
      ),
  });
}

export function useAddLabel(corpusId: string, documentId: string) {
  return useLabelChange(corpusId, documentId, (label: LabelRequest) =>
    fetchJson<Label>(`${BASE}/documents/${documentId}/annotations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(label),
    }),
  );
}

export function useRemoveLabel(corpusId: string, documentId: string) {
  return useLabelChange(corpusId, documentId, (componentId: string) =>
    fetchDelete(`${BASE}/annotations/${componentId}`),
  );
}

export function useUploadDocument(corpusId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return fetchJson(`${BASE}/corpora/${corpusId}/documents`, {
        method: "POST",
        body: form,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["documents", corpusId] });
      qc.invalidateQueries({ queryKey: ["corpora", corpusId] });
    },
  });
}

export function useDeleteDocument(corpusId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => fetchDelete(`${BASE}/documents/${documentId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["argument-graph", corpusId] });
      qc.invalidateQueries({ queryKey: ["documents", corpusId] });
      qc.invalidateQueries({ queryKey: ["corpora", corpusId] });
    },
  });
}
