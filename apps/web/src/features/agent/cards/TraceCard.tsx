import { KindMark } from "@/components/KindMark";
import type { ToulminComponentType, TraceChain } from "@/lib/types";
import { Card, ComponentTag, HandleChip } from "./primitives";

function ChainStep({
  type,
  last,
  children,
}: {
  type: ToulminComponentType;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2">
      <div className="relative flex w-3.5 shrink-0 flex-col items-center pt-1">
        <span className="z-10 rounded-full bg-card p-px ring-2 ring-card">
          <KindMark type={type} size={11} />
        </span>
        {!last && <div className="w-px flex-1" style={{ background: "var(--color-border)" }} />}
      </div>
      <div className="min-w-0 flex-1 pb-2">{children}</div>
    </div>
  );
}

export function TraceCard({
  chains,
  argTags,
}: {
  chains: TraceChain[];
  argTags?: Record<string, string>;
}) {
  if (chains.length === 0) {
    return (
      <Card title="Inference Chain">
        <p className="text-[10px] leading-relaxed text-muted-foreground">
          No claim-bearing arguments in the selection to trace.
        </p>
      </Card>
    );
  }
  return (
    <Card title="Inference Chain" count={chains.length > 1 ? chains.length : undefined}>
      {chains.map((c) => (
        <div key={c.argument_id} className="space-y-1.5">
          {chains.length > 1 && (
            <HandleChip handle={argTags?.[c.argument_id] ?? "arg"} argumentId={c.argument_id} />
          )}
          <div className="-mb-1">
            <ChainStep type="claim">
              <ComponentTag type="claim" />
              <p className="mt-1 text-[11px] leading-relaxed text-foreground/85">{c.claim_text}</p>
            </ChainStep>
            <ChainStep type="warrant">
              <ComponentTag
                type="warrant"
                label={c.warrant_type ? `Warrant · ${c.warrant_type}` : undefined}
              />
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {c.warrant_text}
              </p>
            </ChainStep>
            <ChainStep type={c.has_backing ? "backing" : "qualifier"} last>
              <ComponentTag
                type={c.has_backing ? "backing" : "qualifier"}
                label={c.has_backing ? "Backed" : "No backing"}
              />
              {c.linchpin_type && (
                <span className="ml-1 inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[9px] font-medium capitalize text-foreground/70">
                  linchpin · {c.linchpin_type}
                </span>
              )}
            </ChainStep>
          </div>
          <p className="text-[9px] uppercase tracking-wide text-muted-foreground/60">
            {c.roles.length} of 4 roles present
          </p>
        </div>
      ))}
    </Card>
  );
}
