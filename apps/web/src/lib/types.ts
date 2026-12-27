import type { EdgeKind, NodeKind } from "./grammar.gen";

export type UseCase = "intelligence" | "science" | "policy";
type RetractionStatus = "active" | "retracted" | "corrected" | "expression_of_concern";

export interface CorpusContext {
  use_case: UseCase | null;
  role: string | null;
  domain: string | null;
  custom_instructions: string | null;
  extraction_focus: string | null;
}

export type ClaimType = "empirical" | "normative" | "methodological" | "interpretive";
export type WarrantType =
  | "causal"
  | "analogical"
  | "authoritative"
  | "sign"
  | "statistical"
  | "definitional";
export type QualifierStrength = "strong" | "moderate" | "weak" | "hedged" | "none";
export type GroundsType =
  | "statistical"
  | "observational"
  | "experimental"
  | "theoretical"
  | "anecdotal"
  | "tabular"
  | "figure";
type RebuttalType = "undercutting" | "rebutting" | "undermining";
export type ValidationStatus = "pending" | "confirmed" | "modified" | "rejected";
export type RelationSource = "same_doc" | "corpus" | "external";
type ExtractionMethod = "inferred" | "explicit";
type PipelineStage =
  | "queued"
  | "parsing"
  | "segmenting"
  | "extracting"
  | "verifying"
  | "grounding"
  | "embedding"
  | "coreferring"
  | "clustering"
  | "relating"
  | "resolving_temporal"
  | "projecting"
  | "completed"
  | "failed";

export interface Corpus {
  id: string;
  name: string;
  description: string;
  tags: string[];
  context: CorpusContext | null;
  created_at: string;
  document_count: number;
  argument_count: number;
}

export interface ArgumentSpan {
  argument_id: string;
  start: number;
  end: number;
}

export interface Document {
  id: string;
  corpus_id: string;
  filename: string;
  title: string;
  authors: string[];
  year: number | null;
  doi: string | null;
  source_type: string;
  sentence_count: number;
  char_count: number;
  created_at: string;
  publication_date: string | null;
  retraction_status: RetractionStatus;
  argument_spans: ArgumentSpan[];
}

export type ComponentOrigin = "extracted" | "annotated";

export interface Claim {
  id: string;
  origin: ComponentOrigin;
  argument_id: string;
  text: string;
  claim_type: ClaimType | null;
  topic_cluster_id: string | null;
  quote: string | null;
  valid_from: string | null;
  valid_until: string | null;
}

export interface Warrant {
  id: string;
  origin: ComponentOrigin;
  argument_id: string;
  text: string;
  warrant_type: WarrantType | null;
  reasoning_trace: string;
  extraction_method: ExtractionMethod;
  validation_status: ValidationStatus;
  original_text: string | null;
  quote: string | null;
  valid_from: string | null;
  valid_until: string | null;
  temporal_scope_text: string | null;
}

export interface TableData {
  markdown: string;
  num_rows: number;
  num_cols: number;
  caption: string;
  footnotes: string[];
  truncated: boolean;
}

export interface Grounds {
  id: string;
  origin: ComponentOrigin;
  argument_id: string;
  text: string;
  grounds_type: GroundsType | null;
  is_grounded: boolean | null;
  quote: string | null;
  table: TableData | null;
  valid_from: string | null;
  valid_until: string | null;
}

export interface Backing {
  id: string;
  origin: ComponentOrigin;
  argument_id: string;
  warrant_id: string | null;
  text: string;
  source: string;
  source_ref: string | null;
  source_document_id: string | null;
  quote: string | null;
  valid_from: string | null;
  valid_until: string | null;
}

export interface Rebuttal {
  id: string;
  origin: ComponentOrigin;
  argument_id: string;
  text: string;
  rebuttal_type: RebuttalType;
  target_claim_id: string | null;
  target_warrant_id: string | null;
  addressed: "yes" | "no" | "partial";
  quote: string | null;
  introduced_at: string | null;
}

export interface Qualifier {
  id: string;
  origin: ComponentOrigin;
  argument_id: string;
  text: string;
  strength: QualifierStrength | null;
  quote: string | null;
}

export interface Argument {
  id: string;
  document_id: string;
  corpus_id: string;
  source_span_start: number;
  source_span_end: number;
  source_span_text: string;
  section_path: string[];
  created_at: string;
}

export interface ArgumentDetail {
  argument: Argument;
  claim: Claim | null;
  qualifiers: Qualifier[];
  grounds: Grounds[];
  warrants: Warrant[];
  backings: Backing[];
  rebuttals: Rebuttal[];
  document: Document | null;
}

export interface PipelineRun {
  id: string;
  corpus_id: string;
  stage: PipelineStage;
  progress: number;
  total_documents: number;
  processed_documents: number;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
  stalled: boolean;
  metrics: RunMetrics;
}

export interface RunMetrics {
  blocks?: Record<string, number>;
  segments?: Record<string, number>;
  passages?: Record<string, number>;
  arguments?: Record<string, number>;
  grounds?: Record<string, number>;
  warrants?: Record<string, number>;
  quotes?: Record<string, number>;
  tables?: Record<string, number>;
  claims?: Record<string, number>;
  backings?: Record<string, number>;
  llm?: Record<string, number>;
  models?: Record<string, number>;
  stage_ms?: Record<string, number>;
}

export type PipelineStreamEvent =
  | { event: "run_stage"; stage: PipelineStage; progress: number }
  | {
      event: "documents_processed";
      stage: PipelineStage;
      processed: number;
      total: number;
      progress: number;
    }
  | {
      event: "stage_started";
      stage: string;
      done: number;
      total: number;
      document_id: string | null;
    }
  | {
      event: "stage_advanced";
      stage: string;
      done: number;
      total: number;
      detail: string;
      document_id: string | null;
    }
  | {
      event: "stage_finished";
      stage: string;
      done: number;
      total: number;
      summary: string;
      elapsed_ms: number;
      document_id: string | null;
    }
  | { event: "pipeline_done"; stage: PipelineStage; progress: number }
  | { event: "error"; stage: PipelineStage; detail: string };

export type ToulminComponentType = Exclude<NodeKind, "theme">;

export type ToulminEdgeType = EdgeKind;

export interface ToulminComponentNode {
  id: string;
  origin?: ComponentOrigin;
  component_type: ToulminComponentType;
  text: string;
  argument_id: string;
  document_id: string;
  topic_cluster_id?: string | null;
  claim_type?: ClaimType | null;
  grounds_type?: GroundsType | null;
  warrant_type?: WarrantType | null;
  validation_status?: ValidationStatus | null;
  addressed?: "yes" | "no" | "partial" | null;
  qualifier_strength?: QualifierStrength | null;
  backing_source?: RelationSource | null;
  valid_from?: string | null;
  valid_until?: string | null;
  projection_x?: number | null;
  projection_y?: number | null;
}

export interface ToulminComponentEdge {
  source_id: string;
  target_id: string;
  edge_type: ToulminEdgeType;
}

export interface TopicCluster {
  id: string;
  label: string;
  representative_claim: string;
  argument_count: number;
}

export interface ToulminGraphData {
  nodes: ToulminComponentNode[];
  edges: ToulminComponentEdge[];
  topic_clusters: TopicCluster[];
}

export interface Mark {
  component_id: string;
  start: number;
  end: number;
}

export interface SourceRun {
  at: number;
  offset: number;
}

export interface MarkedText {
  text: string;
  source: SourceRun[];
  marks: Mark[];
}

interface ReaderElementBase {
  start: number;
  page: number | null;
}

export interface HeadingElement extends ReaderElementBase {
  kind: "heading";
  level: number;
  content: MarkedText;
}

export interface ParagraphElement extends ReaderElementBase {
  kind: "paragraph";
  content: MarkedText;
}

export interface ListElement extends ReaderElementBase {
  kind: "list";
  bulleted: boolean;
  items: MarkedText[];
}

export interface TableRow {
  cells: { content: MarkedText; columns: number }[];
  is_group: boolean;
}

export interface TableElement extends ReaderElementBase {
  kind: "table";
  caption: MarkedText | null;
  header: TableRow[];
  rows: TableRow[];
  notes: MarkedText[];
  component_ids: string[];
}

export interface FigureElement extends ReaderElementBase {
  kind: "figure";
  ordinal: number;
  aspect_ratio: number | null;
  component_ids: string[];
  caption: MarkedText;
}

export interface FootnotesElement extends ReaderElementBase {
  kind: "footnotes";
  items: MarkedText[];
}

export interface PreformattedElement extends ReaderElementBase {
  kind: "preformatted";
  content: MarkedText;
}

export type ReaderElement =
  | HeadingElement
  | ParagraphElement
  | ListElement
  | TableElement
  | FigureElement
  | FootnotesElement
  | PreformattedElement;

export interface ReaderComponent {
  id: string;
  argument_id: string;
  component_type: ToulminComponentType;
  origin: ComponentOrigin;
  text: string;
}

export interface ReaderPassage extends ArgumentSpan {
  claim: string;
  has_warrant: boolean;
}

export interface LabelRequest {
  kind: ToulminComponentType;
  start: number;
  end: number;
  argument_id: string | null;
}

export interface Label {
  id: string;
  argument_id: string;
}

export interface DocumentReader {
  document_id: string;
  extent: number;
  elements: ReaderElement[];
  components: ReaderComponent[];
  passages: ReaderPassage[];
}

interface MessageDeltaPayload {
  delta: string;
}

interface AgentDonePayload {
  exit_reason: "complete" | "error";
}

export interface CitationHandle {
  handle: string;
  number: number;
  argument_id: string;
  component_id: string | null;
  component_type: ToulminComponentType | "argument";
  text_preview: string;
}

interface CitationMapPayload {
  handles: CitationHandle[];
}

export type Robustness = "exposed" | "thin" | "supported";

type LoadBearing = {
  type: string;
  reason: string;
};

export type StabilityResult = {
  argument_id: string;
  robustness: Robustness;
  load_bearing: LoadBearing[];
};

export type GapItem = {
  argument_id: string;
  gap_type: "missing_warrant" | "missing_backing" | "unaddressed_rebuttal";
  description: string;
};

export type TraceChain = {
  argument_id: string;
  claim_text: string;
  warrant_text: string;
  warrant_type: string | null;
  has_backing: boolean;
  roles: string[];
  linchpin_type: string | null;
};

export type ComparePair = {
  argument_id_a: string;
  argument_id_b: string;
  similarity: number;
};

export type CompareArgumentProfile = {
  argument_id: string;
  handle: string;
  claim_text: string;
  claim_type: string | null;
  grounds_count: number;
  warrant_count: number;
  backing_count: number;
  qualifier_count: number;
  rebuttal_count: number;
  roles_present: number;
  robustness: Robustness | null;
  most_critical_type: string | null;
};

type RebuttalCounter = {
  argument_id: string;
  handle: string;
  claim_text: string;
};

type AttackLevel = "claim" | "grounds" | "warrant";

export type ProposalLink = {
  relation: ToulminEdgeType;
  source: ToulminComponentType;
  target: ToulminComponentType;
  handle: string;
};

export type RebuttalCandidate = {
  text: string;
  attack_level: AttackLevel;
  target: string;
  grounded_in: string[];
  kind?: ToulminComponentType;
  links?: ProposalLink[];
};

export type RebuttalPayload = {
  type: "rebuttal";
  counters: RebuttalCounter[];
  candidates: RebuttalCandidate[];
};

export type CompleteCandidate = {
  gap_type: GapItem["gap_type"];
  component_type: "warrant" | "backing" | "qualifier";
  for_handle: string;
  argument_id: string;
  text: string;
  rationale: string;
  kind?: ToulminComponentType;
  links?: ProposalLink[];
};

export type CompletePayload = {
  type: "complete";
  candidates: CompleteCandidate[];
  gaps: GapItem[];
};

export type GenerateCandidate = {
  text: string;
  warrant: string;
  supporting: string[];
  kind?: ToulminComponentType;
  links?: ProposalLink[];
};

type GeneratePayload = {
  type: "generate";
  candidates: GenerateCandidate[];
  evidence_pool_size: number;
};

export type SummaryClaim = {
  handle: string;
  argument_id: string;
  text: string;
  grounds_count: number;
  has_warrant: boolean;
  backed: boolean;
};

type SummaryTheme = { label: string; claims: SummaryClaim[] };
type SummaryConvergence = { handle_a: string; handle_b: string; similarity: number };

export type SummarizePayload = {
  type: "summarize";
  themes: SummaryTheme[];
  convergences: SummaryConvergence[];
  argument_count: number;
};

export type WeaknessKind = "gap" | "linchpin" | "counter";

export type WeaknessItem = {
  kind: WeaknessKind;
  title: string;
  detail: string;
  rank: number;
  handle?: string;
  argument_id?: string;
  gap_type?: "missing_warrant" | "missing_backing" | "unaddressed_rebuttal";
  component_type?: string | null;
  counter_argument_id?: string;
  robustness?: Robustness;
};

type WeaknessPayload = {
  type: "weakness";
  items: WeaknessItem[];
};

export type EvidenceStance = "support" | "attack" | "neutral";

export type EvidencePiece = {
  argument_id: string;
  component_id?: string;
  component_type?: ToulminComponentType;
  handle: string;
  text: string;
  stance: EvidenceStance;
  confidence: number;
  rationale: string;
  theme?: string | null;
  prior_stance?: EvidenceStance;
  authored_link?: boolean;
  off_canvas?: boolean;
};

export type ThemeContribution = {
  label: string;
  argument_count: number;
  supporting?: number;
  opposing?: number;
  strengthens?: number;
  weakens?: number;
};

export type EvidencePayload = {
  type: "evidence";
  hypothesis: { id: string; text: string };
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
  neutral?: EvidencePiece[];
  evidence_pool_size: number;
  themes?: ThemeContribution[];
};

export type WeighHypothesis = {
  id: string;
  label?: string;
  text: string;
  supporting: EvidencePiece[];
  opposing: EvidencePiece[];
  neutral?: EvidencePiece[];
  themes?: ThemeContribution[];
};

export type WeighPayload = {
  type: "weigh";
  hypotheses: WeighHypothesis[];
  evidence_pool_size: number;
  themes?: ThemeContribution[];
};

export type ImpactPayload = {
  type: "impact";
  note: { id: string; text: string };
  strengthens: EvidencePiece[];
  weakens: EvidencePiece[];
  evidence_pool_size: number;
  themes?: ThemeContribution[];
};

export type OperationResultPayload =
  | { type: "stability"; results: StabilityResult[] }
  | { type: "gap"; items: GapItem[] }
  | { type: "trace"; chains: TraceChain[] }
  | { type: "compare"; arguments?: CompareArgumentProfile[]; pairs: ComparePair[] }
  | RebuttalPayload
  | CompletePayload
  | GeneratePayload
  | SummarizePayload
  | WeaknessPayload
  | EvidencePayload
  | WeighPayload
  | ImpactPayload
  | InquirePayload;

interface InquireSource {
  handle: string;
  argument_id: string;
  claim_text: string;
}

export interface InquirePayload {
  type: "inquire";
  question: string;
  sources: InquireSource[];
}

export type SubstrateSpace = "claims" | "evidence" | "warrants" | "qualifiers";

export interface LocateNeighbor {
  component_id: string;
  argument_id: string;
  component_type: ToulminComponentType;
  text: string;
  similarity: number;
}

interface LocatePlacement {
  id: string;
  space: SubstrateSpace;
  x: number;
  y: number;
  neighbors: LocateNeighbor[];
}

export interface LocateResponse {
  placements: LocatePlacement[];
}

type SearchResultKind = "claim" | "grounds" | "warrant" | "backing" | "qualifier" | "rebuttal";

export interface SearchResult {
  kind: SearchResultKind;
  id: string;
  argument_id: string;
  document_id: string;
  text: string;
}

export interface SearchResponse {
  results: SearchResult[];
}

interface GatherCommandResult {
  intent: "gather";
  reply: string;
  kinds: ToulminComponentType[];
  count: number | null;
  component_ids: string[];
}

interface FrameCommandResult {
  intent: "frame";
  reply: string;
  claims: string[];
}

interface AskCommandResult {
  intent: "ask";
  reply: string;
  question: string;
}

interface UnclearCommandResult {
  intent: "unclear";
  reply: string;
}

export type CommandResult =
  | GatherCommandResult
  | FrameCommandResult
  | AskCommandResult
  | UnclearCommandResult;

interface OperationResultEventData {
  operation: string;
  payload: OperationResultPayload;
}

export type AgentSSEEvent =
  | { type: "reasoning"; data: { text: string } }
  | { type: "progress"; data: { done: number; total: number } }
  | { type: "citation_map"; data: CitationMapPayload }
  | { type: "operation.result"; data: OperationResultEventData }
  | { type: "message.delta"; data: MessageDeltaPayload }
  | { type: "message.reset"; data: Record<string, never> }
  | { type: "error"; data: { message: string } }
  | { type: "agent.done"; data: AgentDonePayload };
