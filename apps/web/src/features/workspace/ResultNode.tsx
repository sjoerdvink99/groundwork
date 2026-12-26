import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { AlertTriangle, Check, Loader2, RotateCcw, Sparkles, Square } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type {
  CitationHandle,
  EvidenceStance,
  OperationResultPayload,
  ToulminComponentType,
} from "@/lib/types";
import type { ResultProgress, StanceTarget, WorkspaceResultStatus } from "@/stores/workspace-store";
import { OperationResultCard } from "@/features/agent/cards/OperationResultCard";
import { isUngrounded, tallyTier } from "@/features/agent/cards/stance";
import { KindMark } from "@/components/KindMark";
import { useCitationHover } from "@/lib/hover";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { ClaimTallies, SupportTally } from "./glyphs";
import { NodeActions } from "./NodeActions";
import { gist, useZoomTier } from "./zoom-tier";

const HANDLE_RE = /\[(A\d+(?:\.[A-Za-z]+\d*)?)\]/g;

function count(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

function payloadHeadline(payload: OperationResultPayload): string {
  switch (payload.type) {
    case "evidence":
    case "weigh":
    case "impact":
      return "";
    case "stability": {
      const exposed = payload.results.filter((r) => r.robustness === "exposed").length;
      return exposed > 0
        ? `${count(exposed, "exposed argument")} of ${payload.results.length}`
        : count(payload.results.length, "argument") + " checked";
    }
    case "gap":
      return count(payload.items.length, "gap") + " found";
    case "summarize": {
      const claims = payload.themes.reduce((sum, t) => sum + t.claims.length, 0);
      return `${count(claims, "claim")} · ${count(payload.themes.length, "theme")}`;
    }
    case "weakness": {
      const top = payload.items[0];
      return top
        ? `${count(payload.items.length, "weakness", "weaknesses")} · ${top.title}`
        : "No weaknesses found";
    }
    case "trace":
      return count(payload.chains.length, "inference chain") + " traced";
    case "compare":
      return payload.arguments && payload.arguments.length > 0
        ? count(payload.arguments.length, "argument") + " compared"
        : count(payload.pairs.length, "pair") + " compared";
    case "rebuttal":
      return count(payload.candidates.length, "rebuttal") + " proposed";
    case "complete":
      return `${count(payload.candidates.length, "component")} drafted · ${count(payload.gaps.length, "gap")}`;
    case "generate":
      return count(payload.candidates.length, "candidate") + " generated";
    case "inquire":
      return count(payload.sources.length, "source") + " grounded";
  }
}

interface ResultNodeData extends Record<string, unknown> {
  operation: string;
  label: string;
  status: WorkspaceResultStatus;
  error: string | null;
  progress: ResultProgress | null;
  payload: OperationResultPayload | null;
  text: string;
  reasoning: string[];
  narrationStale: boolean;
  citationMap: Record<string, CitationHandle>;
  corpusId: string;
  onRemove: (id: string) => void;
  onStop: (id: string) => void;
  onRetry: ((id: string) => void) | null;
  onSetStance: (target: StanceTarget, stance: EvidenceStance) => void;
}

function RunProgress({ progress }: { progress: ResultProgress | null }) {
  const judged = progress ? `Judging evidence ${progress.done} of ${progress.total}` : "Working…";
  const share = progress && progress.total > 0 ? progress.done / progress.total : 0;
  return (
    <div className="py-1.5" role="status">
      <p className="text-[11px] text-muted-foreground">{judged}</p>
      {progress && (
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

function UnfinishedRun({ error, onRetry }: { error: string | null; onRetry: (() => void) | null }) {
  return (
    <div className="py-1.5">
      <p
        className={`text-[11px] leading-relaxed ${error ? "text-destructive" : "text-muted-foreground"}`}
      >
        {error ?? "You stopped this run."}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
          className="nodrag mt-1.5 inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent"
        >
          <RotateCcw size={10} />
          Run again
        </button>
      )}
    </div>
  );
}

function ReasoningTrace({ steps }: { steps: string[] }) {
  if (steps.length === 0) return null;
  return (
    <ol className="mb-2 space-y-0.5 border-b pb-2">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-1.5 text-[9px] leading-relaxed text-muted-foreground/70">
          <span className="tabular-nums text-muted-foreground/40">{i + 1}.</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

export type ResultFlowNode = Node<ResultNodeData, "resultNode">;

function CiteBadge({
  handle,
  citationMap,
}: {
  handle: string;
  citationMap: Record<string, CitationHandle>;
}) {
  const selectArgument = useSelectionStore((s) => s.selectArgument);
  const openDetail = useArgumentDetailStore((s) => s.open);

  const citation = citationMap[handle];
  const hoverProps = useCitationHover(
    citation?.component_id ?? null,
    citation?.argument_id ?? null,
  );
  if (!citation) return null;
  const type =
    citation.component_type === "argument"
      ? null
      : (citation.component_type as ToulminComponentType);

  return (
    <button
      {...hoverProps}
      onClick={(e) => {
        e.stopPropagation();
        selectArgument(citation.argument_id);
        openDetail(citation.argument_id, type ?? undefined);
      }}
      className="nodrag mx-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded bg-muted px-1 py-px align-baseline text-[9px] font-semibold leading-none text-foreground/75 ring-1 ring-inset ring-border transition-transform hover:scale-105"
      title={`${type ?? "argument"} · ${citation.text_preview}. Hover to find it in the spaces, click for details.`}
    >
      {type && <KindMark type={type} size={9} />}
      {handle}
      <span className="font-normal text-muted-foreground/70">{type ?? "arg"}</span>
    </button>
  );
}

function renderWithCitations(text: string, citationMap: Record<string, CitationHandle>): string {
  return text.replace(HANDLE_RE, (_match, bare: string) => {
    const citation = citationMap[bare];
    if (!citation) return "";
    const type = citation.component_type === "argument" ? "arg" : citation.component_type;
    return `\`cite:${bare}:${type}\``;
  });
}

function ResultNodeComponent({ id, data, selected }: NodeProps<ResultFlowNode>) {
  const zoomTier = useZoomTier();
  const tier = zoomTier === "overview" ? "min" : zoomTier;
  const citationMap = data.citationMap ?? {};
  const hasMap = Object.keys(citationMap).length > 0;
  const processedText = hasMap
    ? renderWithCitations(data.text, citationMap)
    : data.text.replace(HANDLE_RE, "");
  const wide = data.payload?.type === "weigh";
  const roomy = data.payload?.type === "inquire";
  const widthClass = wide ? "w-[520px]" : roomy ? "w-[560px]" : "w-[300px]";

  if (tier === "min") {
    const headline = data.payload ? payloadHeadline(data.payload) : null;
    const plain = data.text
      .replace(HANDLE_RE, "")
      .replace(/[#*`>_]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const payload = data.payload;
    return (
      <div
        className={`gw-pill ${widthClass} overflow-hidden rounded-xl border bg-card px-3 py-2.5 shadow-md ${
          selected ? "ring-2 ring-primary/70" : ""
        }`}
        style={{
          borderColor: "color-mix(in oklch, var(--color-primary) 35%, var(--color-border))",
        }}
      >
        <Handle type="target" position={Position.Left} />
        <div className="flex items-center gap-1.5">
          <Sparkles size={14} className="shrink-0 text-primary" />
          <span className="text-[15px] font-semibold">{data.label}</span>
          {data.status === "running" && (
            <Loader2 size={13} className="animate-spin text-muted-foreground" />
          )}
          {data.status === "error" && <span className="text-[12px] text-destructive">failed</span>}
        </div>
        {payload?.type === "evidence" ? (
          isUngrounded(payload.supporting.length, payload.opposing.length) ? (
            <p className="mt-1.5 text-[13px] font-medium text-muted-foreground">
              No bearing evidence
            </p>
          ) : (
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground/80">
                {tallyTier(payload.supporting.length, payload.opposing.length)}
              </span>
              <SupportTally
                supportCount={payload.supporting.length}
                attackCount={payload.opposing.length}
                size={18}
              />
            </div>
          )
        ) : payload?.type === "weigh" ? (
          <div className="mt-1.5">
            <ClaimTallies
              claims={payload.hypotheses.map((h) => ({
                id: h.id,
                text: h.text,
                supportCount: h.supporting.length,
                attackCount: h.opposing.length,
              }))}
              width={wide ? 480 : 268}
            />
          </div>
        ) : payload?.type === "impact" ? (
          <p className="mt-1 flex items-center gap-2 text-[15px] font-semibold tabular-nums">
            <span style={{ color: "var(--color-backing)" }}>
              ↑{payload.strengthens.length} strengthened
            </span>
            <span style={{ color: "var(--color-rebuttal)" }}>
              ↓{payload.weakens.length} weakened
            </span>
          </p>
        ) : headline ? (
          <p className="mt-1 text-[16px] font-medium leading-snug text-foreground">{headline}</p>
        ) : (
          plain && (
            <p className="mt-1 line-clamp-3 text-[14px] leading-snug text-muted-foreground">
              {gist(plain, 18)}
            </p>
          )
        )}
        <Handle type="source" position={Position.Right} />
      </div>
    );
  }

  return (
    <div
      className={`gw-pill group ${widthClass} overflow-hidden rounded-xl border bg-card shadow-md ${
        selected ? "ring-2 ring-primary/70" : ""
      }`}
      style={{ borderColor: "color-mix(in oklch, var(--color-primary) 35%, var(--color-border))" }}
    >
      <Handle type="target" position={Position.Left} />
      <div
        className="flex items-center gap-1.5 border-b px-2.5 py-1.5"
        style={{ background: "color-mix(in oklch, var(--color-primary) 6%, transparent)" }}
      >
        <Sparkles size={12} className="shrink-0 text-primary" />
        <span className="text-[11px] font-semibold">{data.label}</span>
        {data.status === "running" ? (
          <Loader2 size={11} className="animate-spin text-muted-foreground" />
        ) : data.status === "done" ? (
          <Check size={11} className="text-muted-foreground/60" />
        ) : null}
        {data.status === "running" && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              data.onStop(id);
            }}
            title="Stop this run"
            aria-label="Stop this run"
            className="nodrag rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Square size={9} fill="currentColor" />
          </button>
        )}
        <NodeActions removeTitle="Remove result" onRemove={() => data.onRemove(id)} />
      </div>

      <div
        className={`nodrag nowheel ${wide ? "max-h-[420px]" : roomy ? "max-h-none" : "max-h-[320px]"} overflow-y-auto px-2.5 py-2`}
      >
        <ReasoningTrace steps={data.reasoning ?? []} />
        {data.payload && (
          <OperationResultCard
            payload={data.payload}
            corpusId={data.corpusId}
            citationMap={citationMap}
            onSetStance={(claimId, evidenceKey, stance) =>
              data.onSetStance({ resultId: id, claimId, evidenceKey }, stance)
            }
          />
        )}
        {processedText.trim() && data.narrationStale && (
          <div
            className="mt-2 flex items-start gap-1.5 rounded-md border px-2 py-1"
            style={{
              borderColor: "color-mix(in oklch, var(--color-qualifier) 45%, transparent)",
              background: "color-mix(in oklch, var(--color-qualifier) 8%, transparent)",
            }}
          >
            <AlertTriangle size={10} className="mt-px shrink-0 text-muted-foreground/70" />
            <span className="text-[9px] leading-relaxed text-muted-foreground/80">
              Written before your overrides. The figures above are current. This text is not.
            </span>
          </div>
        )}
        {processedText.trim() && (
          <div className="prose prose-xs max-w-none text-[11px] leading-relaxed text-foreground/80 [&_h1]:text-[13px] [&_h2]:text-[12px] [&_h3]:text-[11px] [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_p]:my-1 [&_strong]:font-semibold [&_code]:rounded [&_code]:bg-transparent [&_code]:p-0">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                code({ children }) {
                  const raw = String(children);
                  if (raw.startsWith("cite:")) {
                    const handle = raw.slice(5, raw.lastIndexOf(":"));
                    return <CiteBadge handle={handle} citationMap={citationMap} />;
                  }
                  return (
                    <code className="rounded bg-muted px-1 py-px text-[10px]">{children}</code>
                  );
                },
              }}
            >
              {processedText}
            </ReactMarkdown>
          </div>
        )}
        {data.status === "running" && !data.payload && <RunProgress progress={data.progress} />}
        {(data.status === "error" || data.status === "stopped") && (
          <UnfinishedRun
            error={data.status === "error" ? (data.error ?? "This run did not finish.") : null}
            onRetry={data.onRetry && (() => data.onRetry?.(id))}
          />
        )}
      </div>
    </div>
  );
}

export const ResultNode = memo(ResultNodeComponent);
