import { useMemo } from "react";
import type { CitationHandle, OperationResultPayload } from "@/lib/types";
import { argumentTags } from "./citations";
import { StabilityCard } from "./StabilityCard";
import { GapCard } from "./GapCard";
import { TraceCard } from "./TraceCard";
import { CompareCard } from "./CompareCard";
import { RebuttalCard } from "./RebuttalCard";
import { CompleteCard } from "./CompleteCard";
import { GenerateCard } from "./GenerateCard";
import { EvidenceCard } from "./EvidenceCard";
import { WeighCard } from "./WeighCard";
import { ImpactCard } from "./ImpactCard";
import { SummaryCard } from "./SummaryCard";
import { WeaknessCard } from "./WeaknessCard";
import { InquireCard } from "./InquireCard";

export function OperationResultCard({
  payload,
  corpusId,
  citationMap,
  onPayloadChange,
}: {
  payload: OperationResultPayload;
  corpusId: string;
  citationMap?: Record<string, CitationHandle>;
  onPayloadChange?: (payload: OperationResultPayload) => void;
}) {
  const argTags = useMemo(() => argumentTags(citationMap), [citationMap]);

  if (payload.type === "stability")
    return <StabilityCard results={payload.results} argTags={argTags} />;
  if (payload.type === "gap")
    return <GapCard items={payload.items} corpusId={corpusId} argTags={argTags} />;
  if (payload.type === "summarize") return <SummaryCard payload={payload} />;
  if (payload.type === "weakness") return <WeaknessCard payload={payload} corpusId={corpusId} />;
  if (payload.type === "trace") return <TraceCard chains={payload.chains} argTags={argTags} />;
  if (payload.type === "compare")
    return (
      <CompareCard argumentsProfiles={payload.arguments} pairs={payload.pairs} argTags={argTags} />
    );
  if (payload.type === "rebuttal")
    return <RebuttalCard payload={payload} corpusId={corpusId} citationMap={citationMap} />;
  if (payload.type === "complete") return <CompleteCard payload={payload} corpusId={corpusId} />;
  if (payload.type === "generate")
    return (
      <GenerateCard candidates={payload.candidates} corpusId={corpusId} citationMap={citationMap} />
    );
  if (payload.type === "evidence")
    return <EvidenceCard payload={payload} corpusId={corpusId} onPayloadChange={onPayloadChange} />;
  if (payload.type === "weigh")
    return <WeighCard payload={payload} corpusId={corpusId} onPayloadChange={onPayloadChange} />;
  if (payload.type === "impact") return <ImpactCard payload={payload} corpusId={corpusId} />;
  if (payload.type === "inquire")
    return <InquireCard payload={payload} citationMap={citationMap} />;
  return null;
}
