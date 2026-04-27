import { describe, expect, it } from "vitest";
import type { PipelineRun, PipelineStreamEvent } from "@/lib/types";
import {
  DOCUMENT_PHASE_WEIGHT,
  EMPTY_ACTIVITY,
  currentStageLabel,
  overallProgress,
  reduceActivity,
  type PipelineActivity,
} from "../activity";

function fold(events: PipelineStreamEvent[]): PipelineActivity {
  return events.reduce(
    (state, event, index) => reduceActivity(state, event, index + 1),
    EMPTY_ACTIVITY,
  );
}

function run(overrides: Partial<PipelineRun> = {}): PipelineRun {
  return {
    id: "run-1",
    corpus_id: "corpus-1",
    stage: "extracting",
    progress: 0,
    total_documents: 4,
    processed_documents: 0,
    error_message: null,
    started_at: new Date().toISOString(),
    completed_at: null,
    stalled: false,
    metrics: {},
    ...overrides,
  };
}

describe("reduceActivity", () => {
  it("keeps one active entry per document and stage", () => {
    const activity = fold([
      { event: "stage_started", stage: "extract", done: 0, total: 12, document_id: "d1" },
      {
        event: "stage_advanced",
        stage: "extract",
        done: 3,
        total: 12,
        detail: "a claim",
        document_id: "d1",
      },
      { event: "stage_started", stage: "extract", done: 0, total: 8, document_id: "d2" },
    ]);

    expect(activity.active).toHaveLength(2);
    expect(activity.active.find((e) => e.documentId === "d1")).toMatchObject({
      done: 3,
      total: 12,
      detail: "a claim",
    });
  });

  it("moves a finished stage from active into the log", () => {
    const activity = fold([
      { event: "stage_started", stage: "extract", done: 0, total: 12, document_id: "d1" },
      {
        event: "stage_finished",
        stage: "extract",
        done: 12,
        total: 12,
        summary: "9 arguments",
        elapsed_ms: 61_000,
        document_id: "d1",
      },
    ]);

    expect(activity.active).toHaveLength(0);
    expect(activity.log).toHaveLength(1);
    expect(activity.log[0]).toMatchObject({ stage: "extract", summary: "9 arguments" });
  });

  it("records a failure and clears in-flight work", () => {
    const activity = fold([
      { event: "stage_started", stage: "extract", done: 0, total: 12, document_id: "d1" },
      { event: "error", stage: "failed", detail: "Task 4 failed" },
    ]);

    expect(activity.active).toHaveLength(0);
    expect(activity.failure).toBe("Task 4 failed");
  });
});

describe("overallProgress", () => {
  it("credits documents in flight by how far their stage has run", () => {
    const activity = fold([
      { event: "stage_started", stage: "extract", done: 0, total: 10, document_id: "d1" },
      {
        event: "stage_advanced",
        stage: "extract",
        done: 5,
        total: 10,
        detail: "…",
        document_id: "d1",
      },
    ]);

    const expected = ((0 + 2.5 / 6) / 4) * DOCUMENT_PHASE_WEIGHT;
    expect(overallProgress(run(), activity)).toBeCloseTo(expected, 10);
  });

  it("never credits more than the documents that exist", () => {
    const activity = fold([
      { event: "documents_processed", stage: "embedding", processed: 4, total: 4, progress: 0.6 },
      { event: "stage_started", stage: "extract", done: 0, total: 10, document_id: "d1" },
    ]);

    expect(overallProgress(run(), activity)).toBeCloseTo(DOCUMENT_PHASE_WEIGHT, 10);
  });

  it("follows the reported progress through the corpus stages", () => {
    const activity = fold([{ event: "run_stage", stage: "relating", progress: 0.8 }]);
    expect(overallProgress(run({ progress: 0.7 }), activity)).toBeCloseTo(0.8, 10);
  });

  it("completes on the done event", () => {
    const activity = fold([{ event: "pipeline_done", stage: "completed", progress: 1 }]);
    expect(overallProgress(run(), activity)).toBe(1);
  });
});

describe("currentStageLabel", () => {
  it("prefers the corpus stage over per-document work", () => {
    const activity = fold([
      { event: "stage_started", stage: "extract", done: 0, total: 4, document_id: "d1" },
      { event: "stage_started", stage: "cluster", done: 0, total: 1, document_id: null },
    ]);
    expect(currentStageLabel(run(), activity)).toBe("Clustering claims");
  });

  it("reports the earliest document stage still running", () => {
    const activity = fold([
      { event: "stage_started", stage: "embed", done: 0, total: 1, document_id: "d1" },
      { event: "stage_started", stage: "verify", done: 0, total: 6, document_id: "d2" },
    ]);
    expect(currentStageLabel(run(), activity)).toBe("Verifying warrants");
  });

  it("falls back to the run stage when nothing is streaming", () => {
    expect(currentStageLabel(run({ stage: "queued" }), EMPTY_ACTIVITY)).toBe("Queued");
  });
});
