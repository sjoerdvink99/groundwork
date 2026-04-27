import type { CitationHandle, InquirePayload } from "@/lib/types";
import { Card, HandleChip } from "./primitives";

export function InquireCard({
  payload,
  citationMap,
}: {
  payload: InquirePayload;
  citationMap?: Record<string, CitationHandle>;
}) {
  const { question, sources } = payload;

  return (
    <Card title="Grounded in" count={sources.length || undefined}>
      {question && (
        <p className="text-[10px] font-medium leading-relaxed text-foreground/80">{question}</p>
      )}
      {sources.length === 0 ? (
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No matching arguments were found in the corpus for this question.
        </p>
      ) : (
        <div className="space-y-1.5">
          {sources.map((source) => (
            <div
              key={source.argument_id}
              className="flex items-start gap-2 rounded-md border-l-2 border-border pl-2"
            >
              <HandleChip
                handle={source.handle}
                argumentId={source.argument_id}
                citation={citationMap?.[source.handle]}
              />
              <p className="min-w-0 flex-1 text-[10px] leading-relaxed text-muted-foreground">
                {source.claim_text}
              </p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
