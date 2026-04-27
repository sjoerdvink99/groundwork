import type {
  CitationHandle,
  EvidencePiece,
  ImpactPayload,
  OperationResultPayload,
  UseCase,
} from "@/lib/types";
import type { OperationParams, OperationRecord } from "@/stores/workspace-ops";
import type {
  Assessment,
  SemanticGroup,
  WorkspaceNode,
  WorkspaceResult,
} from "@/stores/workspace-store";

export interface BriefInput {
  corpusName: string;
  nodes: WorkspaceNode[];
  results: WorkspaceResult[];
  assessments: Record<string, Assessment>;
  labels: Map<string, string>;
  groups?: SemanticGroup[];
  useCase?: UseCase | null;
  log?: OperationRecord[];
}

interface BriefFrame {
  title: string;
  claims: string;
  evidence: string;
  themes: string;
  findings: string;
  workingSet: string;
  verdicts: [string, string, string, string];
}

const DEFAULT_FRAME: BriefFrame = {
  title: "Analyst brief",
  claims: "Claims under test",
  evidence: "Analyst evidence",
  themes: "Analyst themes",
  findings: "Findings",
  workingSet: "Working set",
  verdicts: ["Well supported", "Mixed support", "Weakly supported", "Unsupported"],
};

const FRAMES: Record<UseCase, BriefFrame> = {
  intelligence: {
    title: "Intelligence assessment",
    claims: "Key judgments",
    evidence: "Analyst reporting",
    themes: "Analytic organization",
    findings: "Supporting analysis",
    workingSet: "Assessed material",
    verdicts: [
      "High confidence — well supported",
      "Moderate confidence — mixed support",
      "Low confidence — weakly supported",
      "Unsupported",
    ],
  },
  science: {
    title: "Review synthesis",
    claims: "Claims assessed",
    evidence: "Reviewer evidence",
    themes: "Corpus organization",
    findings: "Analysis",
    workingSet: "Reviewed material",
    verdicts: [
      "Strong evidential support",
      "Mixed findings",
      "Weak support",
      "Unsupported in the corpus",
    ],
  },
  policy: {
    title: "Policy brief",
    claims: "Positions assessed",
    evidence: "Analyst evidence",
    themes: "Thematic organization",
    findings: "Analysis",
    workingSet: "Source material",
    verdicts: ["Well supported", "Contested", "Weakly supported", "Unsupported"],
  },
};

export function briefFrame(useCase: UseCase | null | undefined): BriefFrame {
  return useCase ? FRAMES[useCase] : DEFAULT_FRAME;
}

const SPACE_LABELS: Record<SemanticGroup["space"], string> = {
  claims: "Claim Space",
  evidence: "Evidence Space",
  warrants: "Warrant Space",
  qualifiers: "Qualifier & Rebuttal Space",
};

const HANDLE_RE = /\[(A\d+(?:\.[A-Za-z]+\d*)?)\]/g;

const ASSESSMENT_LABELS: Record<Assessment, string> = {
  confirmed: "Confirmed",
  questioned: "Questioned",
  rejected: "Rejected",
};

interface Grounding {
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
  poolSize: number;
}

class CitationRegistry {
  private numbers = new Map<string, number>();
  private definitions: string[] = [];

  register(citation: CitationHandle): number {
    const key = citation.component_id ?? citation.argument_id;
    const existing = this.numbers.get(key);
    if (existing) return existing;
    const number = this.numbers.size + 1;
    this.numbers.set(key, number);
    this.definitions.push(
      `[^${number}]: ${citation.component_type} — "${clean(citation.text_preview)}"`,
    );
    return number;
  }

  footnotes(): string[] {
    return this.definitions;
  }
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function cell(text: string): string {
  return clean(text).replace(/\|/g, "\\|");
}

function verdict(support: number, attack: number, frame: BriefFrame): string {
  if (attack === 0) return frame.verdicts[0];
  if (support > attack) return frame.verdicts[1];
  if (support === attack) return frame.verdicts[2];
  return frame.verdicts[3];
}

function describeRecord(record: OperationRecord): string {
  switch (record.name) {
    case "MATERIALIZE": {
      const params = record.params as OperationParams["MATERIALIZE"];
      if ("theme" in params) return "Placed a theme on the canvas";
      const n = params.components.length;
      return `Materialized ${n} corpus component${n === 1 ? "" : "s"}`;
    }
    case "AUTHOR": {
      const params = record.params as OperationParams["AUTHOR"];
      return params.kind ? `Authored a ${params.kind}` : "Revised authored text";
    }
    case "LINK": {
      const params = record.params as OperationParams["LINK"];
      return `Linked ${params.relation}`;
    }
    case "RELABEL": {
      const params = record.params as OperationParams["RELABEL"];
      return `Relabelled a link to ${params.relation}`;
    }
    case "DELETE": {
      const params = record.params as OperationParams["DELETE"];
      if (params.nodeId) return "Removed a node";
      if (params.edgeId) return "Removed a link";
      if (params.resultId) return "Removed a result";
      return "Removed a theme from the canvas";
    }
    case "GROUP": {
      const params = record.params as OperationParams["GROUP"];
      return `Grouped ${params.group.componentIds.length} components as "${clean(params.group.label)}"`;
    }
    case "INTERPRET": {
      const params = record.params as OperationParams["INTERPRET"];
      return params.label !== undefined ? "Renamed a theme" : "Interpreted a theme";
    }
    case "DISSOLVE":
      return "Dissolved a theme";
    case "OVERRIDE": {
      const params = record.params as OperationParams["OVERRIDE"];
      return `Overrode a stance to ${params.stance}`;
    }
    case "SET_ASIDE": {
      const params = record.params as OperationParams["SET_ASIDE"];
      return params.aside ? "Set evidence aside" : "Restored set-aside evidence";
    }
    case "ASSESS": {
      const params = record.params as OperationParams["ASSESS"];
      return params.assessment
        ? `Assessed a component as ${params.assessment}`
        : "Cleared an assessment";
    }
    case "PROMOTE": {
      const params = record.params as OperationParams["PROMOTE"];
      return `Adopted a generated ${params.kind}`;
    }
    case "RECORD": {
      const params = record.params as OperationParams["RECORD"];
      return `Ran ${params.result.label}`;
    }
  }
}

const LOG_DISPLAY_LIMIT = 120;

function derivationLines(log: OperationRecord[]): string[] {
  if (log.length === 0) return [];
  const shown = log.slice(-LOG_DISPLAY_LIMIT);
  const lines = [
    "",
    "## Appendix — derivation log",
    "",
    `Every element of this brief traces to one of ${log.length} logged operations${
      log.length > shown.length ? ` (last ${shown.length} shown)` : ""
    }; replaying the log reconstructs the workspace.`,
    "",
    "| Time | Actor | Operation |",
    "| --- | --- | --- |",
  ];
  for (const record of shown) {
    const time = new Date(record.ts).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    lines.push(
      `| ${time} | ${record.actor === "agent" ? "AI" : "Analyst"} | ${cell(describeRecord(record))} |`,
    );
  }
  return lines;
}

function narration(
  text: string,
  citationMap: Record<string, CitationHandle>,
  registry: CitationRegistry,
): string {
  return text
    .replace(HANDLE_RE, (_match, bare: string) => {
      const citation = citationMap[bare];
      if (!citation) return "";
      return `[^${registry.register(citation)}]`;
    })
    .trim();
}

function latestGroundings(results: WorkspaceResult[]): Map<string, Grounding> {
  const groundings = new Map<string, Grounding>();
  for (const result of results) {
    const payload = result.payload;
    if (!payload) continue;
    if (payload.type === "evidence") {
      groundings.set(payload.hypothesis.id, {
        supporting: payload.supporting,
        opposing: payload.opposing,
        poolSize: payload.evidence_pool_size,
      });
    } else if (payload.type === "weigh") {
      for (const hypothesis of payload.hypotheses) {
        groundings.set(hypothesis.id, {
          supporting: hypothesis.supporting,
          opposing: hypothesis.opposing,
          poolSize: payload.evidence_pool_size,
        });
      }
    }
  }
  return groundings;
}

function latestImpacts(results: WorkspaceResult[]): Map<string, ImpactPayload> {
  const impacts = new Map<string, ImpactPayload>();
  for (const result of results) {
    if (result.payload?.type === "impact") impacts.set(result.payload.note.id, result.payload);
  }
  return impacts;
}

function evidenceTable(grounding: Grounding): string[] {
  const rows = [...grounding.supporting, ...grounding.opposing].sort(
    (a, b) => b.confidence - a.confidence,
  );
  if (rows.length === 0) return ["No stance-bearing evidence found."];
  const lines = ["| Stance | Evidence |", "| --- | --- |"];
  for (const row of rows) {
    const stance = row.stance === "support" ? "Supports" : "Opposes";
    lines.push(`| ${stance} | ${cell(row.text)} |`);
  }
  return lines;
}

function impactLines(impact: ImpactPayload): string[] {
  const lines: string[] = [];
  if (impact.strengthens.length > 0) {
    lines.push("**Strengthens:**");
    for (const piece of impact.strengthens) lines.push(`- ${clean(piece.text)}`);
  }
  if (impact.weakens.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("**Weakens:**");
    for (const piece of impact.weakens) lines.push(`- ${clean(piece.text)}`);
  }
  if (lines.length === 0) lines.push("No corpus claims affected.");
  return lines;
}

function isClaimGrounding(payload: OperationResultPayload | null): boolean {
  return payload?.type === "evidence" || payload?.type === "weigh" || payload?.type === "impact";
}

export function buildBrief(input: BriefInput): string {
  const { corpusName, nodes, results, assessments, labels } = input;
  const frame = briefFrame(input.useCase);
  const groups = input.groups ?? [];
  const registry = new CitationRegistry();
  const groundings = latestGroundings(results);
  const impacts = latestImpacts(results);

  const authoredClaims = nodes.filter(
    (n) => n.origin === "authored" && n.componentType === "claim" && n.text.trim(),
  );
  const evidenceNotes = nodes.filter(
    (n) => n.origin === "authored" && n.componentType === "grounds" && n.text.trim(),
  );
  const corpusPills = nodes.filter((n) => n.origin !== "authored");
  const findings = results.filter(
    (r) => r.status === "done" && !isClaimGrounding(r.payload) && r.text.trim(),
  );

  const date = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const out: string[] = [
    `# ${frame.title} — ${corpusName}`,
    "",
    `*${date} · ${authoredClaims.length} claim${authoredClaims.length === 1 ? "" : "s"} under test · ${evidenceNotes.length} analyst evidence note${evidenceNotes.length === 1 ? "" : "s"} · ${findings.length} finding${findings.length === 1 ? "" : "s"}*`,
  ];

  const groundingMargin = (id: string): number => {
    const g = groundings.get(id);
    if (!g) return -Infinity;
    return g.supporting.length - g.opposing.length;
  };

  if (authoredClaims.length > 0) {
    const ranked = [...authoredClaims].sort(
      (a, b) => groundingMargin(b.id) - groundingMargin(a.id),
    );
    out.push("", `## ${frame.claims}`);
    for (const claim of ranked) {
      out.push("", `### ${labels.get(claim.id) ?? "C"} — ${clean(claim.text)}`);
      const grounding = groundings.get(claim.id);
      if (!grounding) {
        out.push("", "Not yet weighed against the corpus.");
        continue;
      }
      const assessment = assessments[claim.componentId];
      const recorded = assessment ? ` · analyst verdict: ${ASSESSMENT_LABELS[assessment]}` : "";
      const bearing = grounding.supporting.length + grounding.opposing.length;
      if (bearing === 0) {
        out.push(
          "",
          `**No bearing evidence** — none of the ${grounding.poolSize} weighed corpus argument${grounding.poolSize === 1 ? "" : "s"} bore on this claim${recorded}.`,
        );
        continue;
      }
      const support = grounding.supporting.length;
      const attack = grounding.opposing.length;
      out.push(
        "",
        `**${verdict(support, attack, frame)} — +${support} / −${attack}** (weighed over ${grounding.poolSize} corpus argument${grounding.poolSize === 1 ? "" : "s"}${recorded})`,
      );
      out.push("", ...evidenceTable(grounding));
    }
  }

  if (evidenceNotes.length > 0) {
    out.push("", `## ${frame.evidence}`);
    for (const note of evidenceNotes) {
      out.push("", `### ${labels.get(note.id) ?? "E"} — ${clean(note.text)}`);
      const impact = impacts.get(note.id);
      if (impact) out.push("", ...impactLines(impact));
      else out.push("", "Impact not yet traced.");
    }
  }

  if (groups.length > 0) {
    out.push(
      "",
      `## ${frame.themes}`,
      "",
      "How the corpus was organized in the spaces — these themes shaped retrieval and stance judgement.",
      "",
      "| Theme | Space | Arguments |",
      "| --- | --- | --- |",
    );
    for (const group of groups) {
      out.push(
        `| ${cell(group.label)} | ${SPACE_LABELS[group.space]} | ${group.argumentIds.length} |`,
      );
    }
    const interpreted = groups.filter((g) => g.interpretation?.trim());
    for (const group of interpreted) {
      out.push("", `**${cell(group.label)}** — ${clean(group.interpretation)}`);
    }
  }

  if (findings.length > 0) {
    out.push("", `## ${frame.findings}`);
    for (const finding of findings) {
      out.push(
        "",
        `### ${finding.label}`,
        "",
        narration(finding.text, finding.citationMap, registry),
      );
    }
  }

  if (corpusPills.length > 0) {
    out.push(
      "",
      `## ${frame.workingSet}`,
      "",
      "| Component | Assessment | Text |",
      "| --- | --- | --- |",
    );
    for (const pill of corpusPills) {
      const assessment = assessments[pill.componentId];
      out.push(
        `| ${pill.componentType}${pill.origin === "generated" ? " (generated)" : ""} | ${assessment ? ASSESSMENT_LABELS[assessment] : "—"} | ${cell(pill.text)} |`,
      );
    }
  }

  const footnotes = registry.footnotes();
  if (footnotes.length > 0) out.push("", "## Sources", "", ...footnotes);

  out.push(...derivationLines(input.log ?? []));

  out.push("");
  return out.join("\n");
}

export function briefFilename(corpusName: string): string {
  const slug = corpusName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `brief-${slug || "workspace"}-${new Date().toISOString().slice(0, 10)}.md`;
}
