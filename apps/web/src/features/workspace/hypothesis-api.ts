import type { EvidenceStance, ToulminComponentType } from "@/lib/types";
import { BASE, fetchJson } from "@/lib/fetch";

export interface ReweighStanceInput {
  stance: EvidenceStance;
}

export interface ReweighEvidenceInput {
  argument_id: string;
  component_id?: string;
  component_type?: ToulminComponentType;
  stances: Record<string, ReweighStanceInput>;
}

export interface ReweighRequestBody {
  hypotheses: { id: string; text: string }[];
  evidence: ReweighEvidenceInput[];
}

export interface ReweighHypothesisResult {
  id: string;
  support_count: number;
  attack_count: number;
}

export interface ReweighResponse {
  hypotheses: ReweighHypothesisResult[];
  ranking: string[];
}

export async function reweighHypotheses(
  corpusId: string,
  body: ReweighRequestBody,
): Promise<ReweighResponse> {
  return fetchJson<ReweighResponse>(`${BASE}/corpora/${corpusId}/hypothesis/reweigh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
