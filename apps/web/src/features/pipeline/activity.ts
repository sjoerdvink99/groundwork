import type { PipelineRun, PipelineStreamEvent } from "@/lib/types";

export const DOCUMENT_PHASE_WEIGHT = 0.6;

export const DOCUMENT_STAGES = [
  "parse",
  "segment",
  "extract",
  "verify",
  "ground",
  "embed",
] as const;

export const STAGE_LABELS: Record<string, string> = {
  parse: "Reading",
  segment: "Segmenting",
  extract: "Extracting arguments",
  verify: "Verifying warrants",
  ground: "Checking grounding",
  embed: "Embedding",
  corefer: "Merging repeated claims",
  similarities: "Warrant similarities",
  cluster: "Clustering claims",
  communities: "Summarising themes",
  relate: "Relating claims",
  temporal: "Resolving time",
  project: "Projecting substrate",
};

export const RUN_STAGE_LABELS: Record<string, string> = {
  queued: "Queued",
  parsing: "Reading",
  segmenting: "Segmenting",
  extracting: "Extracting arguments",
  verifying: "Verifying warrants",
  grounding: "Checking grounding",
  embedding: "Embedding",
  coreferring: "Merging repeated claims",
  clustering: "Clustering claims",
  relating: "Relating claims",
  resolving_temporal: "Resolving time",
  projecting: "Projecting substrate",
  completed: "Completed",
  failed: "Failed",
};

export interface StageActivity {
  key: string;
  documentId: string | null;
  stage: string;
  done: number;
  total: number;
  detail: string;
}

export interface ActivityLogEntry {
  id: number;
  documentId: string | null;
  stage: string;
  summary: string;
  elapsedMs: number;
}

export interface PipelineActivity {
  active: StageActivity[];
  log: ActivityLogEntry[];
  processed: number | null;
  total: number | null;
  progress: number;
  failure: string | null;
  done: boolean;
}

export const EMPTY_ACTIVITY: PipelineActivity = {
  active: [],
  log: [],
  processed: null,
  total: null,
  progress: 0,
  failure: null,
  done: false,
};

const LOG_LIMIT = 200;

function activityKey(documentId: string | null, stage: string): string {
  return `${documentId ?? "corpus"}:${stage}`;
}

function withoutKey(active: StageActivity[], key: string): StageActivity[] {
  return active.filter((entry) => entry.key !== key);
}

export function reduceActivity(
  state: PipelineActivity,
  event: PipelineStreamEvent,
  sequence: number,
): PipelineActivity {
  switch (event.event) {
    case "run_stage":
      return { ...state, progress: Math.max(state.progress, event.progress) };
    case "documents_processed":
      return {
        ...state,
        processed: event.processed,
        total: event.total,
        progress: Math.max(state.progress, event.progress),
      };
    case "stage_started": {
      const key = activityKey(event.document_id, event.stage);
      const entry: StageActivity = {
        key,
        documentId: event.document_id,
        stage: event.stage,
        done: 0,
        total: event.total,
        detail: "",
      };
      return { ...state, active: [...withoutKey(state.active, key), entry] };
    }
    case "stage_advanced": {
      const key = activityKey(event.document_id, event.stage);
      const entry: StageActivity = {
        key,
        documentId: event.document_id,
        stage: event.stage,
        done: event.done,
        total: event.total,
        detail: event.detail,
      };
      return { ...state, active: [...withoutKey(state.active, key), entry] };
    }
    case "stage_finished": {
      const key = activityKey(event.document_id, event.stage);
      const log = [
        ...state.log,
        {
          id: sequence,
          documentId: event.document_id,
          stage: event.stage,
          summary: event.summary,
          elapsedMs: event.elapsed_ms,
        },
      ];
      return {
        ...state,
        active: withoutKey(state.active, key),
        log: log.slice(-LOG_LIMIT),
      };
    }
    case "pipeline_done":
      return { ...state, active: [], progress: 1, done: true };
    case "error":
      return { ...state, active: [], failure: event.detail };
  }
}

function stageFraction(entry: StageActivity): number {
  const index = DOCUMENT_STAGES.indexOf(entry.stage as (typeof DOCUMENT_STAGES)[number]);
  if (index < 0) return 0;
  const within = entry.total > 0 ? Math.min(entry.done / entry.total, 1) : 0;
  return (index + within) / DOCUMENT_STAGES.length;
}

export function overallProgress(
  run: PipelineRun | null | undefined,
  activity: PipelineActivity,
): number {
  const reported = Math.max(run?.progress ?? 0, activity.progress);
  const total = activity.total ?? run?.total_documents ?? 0;
  const processed = activity.processed ?? run?.processed_documents ?? 0;
  if (total <= 0) return Math.min(reported, 1);

  const inflight = activity.active
    .filter((entry) => entry.documentId !== null)
    .reduce((sum, entry) => sum + stageFraction(entry), 0);
  const documents = Math.min(processed + inflight, total);
  const documentProgress = (documents / total) * DOCUMENT_PHASE_WEIGHT;

  return Math.min(Math.max(reported, documentProgress), 1);
}

export function currentStageLabel(
  run: PipelineRun | null | undefined,
  activity: PipelineActivity,
): string {
  const corpusStage = activity.active.find((entry) => entry.documentId === null);
  if (corpusStage) return STAGE_LABELS[corpusStage.stage] ?? corpusStage.stage;

  const documentStages = activity.active
    .filter((entry) => entry.documentId !== null)
    .map((entry) => DOCUMENT_STAGES.indexOf(entry.stage as (typeof DOCUMENT_STAGES)[number]))
    .filter((index) => index >= 0);
  if (documentStages.length > 0) {
    const earliest = DOCUMENT_STAGES[Math.min(...documentStages)];
    return STAGE_LABELS[earliest] ?? earliest;
  }

  return RUN_STAGE_LABELS[run?.stage ?? "queued"] ?? "Working";
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(Math.round(ms / 1000), 0);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m${String(seconds % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}m`;
}

export function estimateRemaining(elapsedMs: number, progress: number): string | null {
  if (progress <= 0.02 || progress >= 1 || elapsedMs <= 0) return null;
  return formatDuration((elapsedMs / progress) * (1 - progress));
}
