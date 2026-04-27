import type { CitationHandle } from "@/lib/types";

export function argumentTags(
  citationMap: Record<string, CitationHandle> | undefined,
): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const citation of Object.values(citationMap ?? {})) {
    if (citation.component_type === "argument") tags[citation.argument_id] = citation.handle;
  }
  return tags;
}
