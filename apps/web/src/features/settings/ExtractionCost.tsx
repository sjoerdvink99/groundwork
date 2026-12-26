import { useExtractionEstimate, type ExtractionEstimate, type LlmProvider } from "./api";

function formatCost(value: number): string {
  if (value === 0) return "$0.00";
  if (value < 0.01) return "<$0.01";
  return `$${value.toFixed(2)}`;
}

function formatCount(value: number): string {
  if (value < 1000) return String(value);
  if (value < 1_000_000) return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)}k`;
  return `${(value / 1_000_000).toFixed(1)}M`;
}

function describe(estimate: ExtractionEstimate, provider: LlmProvider, model: string) {
  const documents =
    estimate.document_count === 1 ? "1 document" : `${estimate.document_count} documents`;

  if (estimate.document_count === 0) {
    return {
      headline: "—",
      detail: <>Upload documents to see what extracting them would cost.</>,
    };
  }

  const workload = (
    <>
      about {formatCount(estimate.segments)} segments and {formatCount(estimate.llm_calls)} model
      calls
    </>
  );

  if (provider === "claude") {
    return {
      headline: "Your Claude plan",
      detail: (
        <>
          Needs {workload} for {documents}. They count toward your plan limits.
        </>
      ),
    };
  }

  if (provider === "local") {
    return {
      headline: "No API cost",
      detail: (
        <>
          Runs on your own hardware. Needs {workload} for {documents}.
        </>
      ),
    };
  }

  const range = estimate.costs[model];

  if (!range) {
    return {
      headline: "Not priced",
      detail: (
        <>
          No list price on record for <span className="font-mono">{model}</span>. Roughly{" "}
          {formatCount(estimate.input_tokens)} input and {formatCount(estimate.output_tokens)}{" "}
          output tokens across {documents}.
        </>
      ),
    };
  }

  return {
    headline: `${formatCost(range.low)} – ${formatCost(range.high)}`,
    detail: (
      <>
        Rough range for {documents} on <span className="font-mono">{model}</span>, with {workload}.
        Actual cost depends on how many segments carry arguments.
      </>
    ),
  };
}

interface Props {
  corpusId: string;
  provider: LlmProvider;
  model: string;
}

export function ExtractionCost({ corpusId, provider, model }: Props) {
  const { data: estimate } = useExtractionEstimate(corpusId);

  if (!estimate) return null;

  const { headline, detail } = describe(estimate, provider, model);

  return (
    <div className="border-t px-3 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[10px] font-medium text-muted-foreground">Extraction estimate</span>
        <span className="text-[12px] font-semibold tabular-nums">{headline}</span>
      </div>
      <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{detail}</p>
      {estimate.unmeasured_documents > 0 && (
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground/70">
          {estimate.unmeasured_documents} document
          {estimate.unmeasured_documents === 1 ? " is" : "s are"} not counted. Run{" "}
          <span className="font-mono">make corpus-measure</span> to read them.
        </p>
      )}
    </div>
  );
}
