import { useCallback, useEffect, useRef } from "react";
import { useReactFlow } from "@xyflow/react";
import { streamAgent } from "@/features/agent/api";
import type {
  CitationHandle,
  OperationResultPayload,
  ToulminGraphData,
  UseCase,
} from "@/lib/types";
import { lensFromPayload } from "@/stores/lens-store";
import { emptyWorkspace } from "@/stores/workspace-ops";
import {
  matchSignature,
  themeNodeId,
  useWorkspaceStore,
  type OperationRequest,
  type Workspace,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import { buildChainInputs, buildComponentResolver, selectChainPieces } from "./chain";
import { collapseRemap, sharedComponentIds } from "./collapse";
import type { Point } from "./relayout";
import { placeResultNode } from "./result-layout";

const STREAM_FLUSH_MS = 120;

const DEFAULT_RESULT_POSITION: Point = { x: 340, y: 60 };
const RESULT_OFFSET_X = 280;

type RunRequest = Omit<OperationRequest, "corpusId">;

function describeRequest({ label, hint, argumentIds, authoredClaims }: RunRequest): string {
  if (authoredClaims?.length === 1) return `${label} for: "${authoredClaims[0].text}"`;
  if (authoredClaims?.length) return `${label} (${authoredClaims.length} claims)`;
  if (hint) return `${label}: ${hint}`;
  return `${label} (${argumentIds.length} argument${argumentIds.length === 1 ? "" : "s"})`;
}

function resultPosition(
  ws: Workspace,
  graph: ToulminGraphData | undefined,
  { pillIds, argumentIds }: RunRequest,
): Point {
  const shared = sharedComponentIds(ws.nodes, graph?.edges ?? [], ws.edges);
  const folded = collapseRemap(ws.nodes, ws.collapsedArguments, shared);
  const collapsed = new Map(ws.collapsedArguments.map((c) => [c.argumentId, c]));
  const visible = (n: WorkspaceNode): Point =>
    (folded.has(n.id) ? collapsed.get(n.argumentId) : undefined) ?? n;
  const related: Point[] = pillIds?.length
    ? [
        ...ws.nodes.filter((n) => pillIds.includes(n.id)).map(visible),
        ...ws.themeNodes.filter((t) => pillIds.includes(themeNodeId(t.groupId))),
      ]
    : ws.nodes.filter((n) => argumentIds.includes(n.argumentId)).map(visible);
  const anchor = related.length
    ? {
        x: Math.max(...related.map((n) => n.x)) + RESULT_OFFSET_X,
        y: Math.min(...related.map((n) => n.y)),
      }
    : DEFAULT_RESULT_POSITION;
  return placeResultNode(anchor, ws.results);
}

export function useOperationRunner({
  corpusId,
  graph,
  useCase,
  storeResults,
  selectedArgumentIds,
  onStanceResult,
}: {
  corpusId: string;
  graph: ToulminGraphData | undefined;
  useCase: UseCase;
  storeResults: WorkspaceResult[];
  selectedArgumentIds: string[];
  onStanceResult: (resultId: string) => void;
}) {
  const addResult = useWorkspaceStore((s) => s.addResult);
  const updateResult = useWorkspaceStore((s) => s.updateResult);
  const queued = useWorkspaceStore((s) => s.operationQueue[0] ?? null);
  const dequeueOperation = useWorkspaceStore((s) => s.dequeueOperation);
  const { fitView } = useReactFlow();

  const controllers = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const active = controllers.current;
    return () => {
      for (const controller of active.values()) controller.abort();
    };
  }, []);

  useEffect(() => {
    const present = new Set(storeResults.map((r) => r.id));
    for (const [id, controller] of controllers.current) {
      if (!present.has(id)) controller.abort();
    }
  }, [storeResults]);

  const materializeChains = useCallback(
    (claimPillIds: string[], payload: OperationResultPayload, resultId: string) => {
      if (payload.type !== "evidence" && payload.type !== "weigh") return;
      const resolveComponent = buildComponentResolver(graph?.nodes ?? []);
      const focusIds = [...claimPillIds, resultId];
      for (const claimPillId of claimPillIds) {
        const store = useWorkspaceStore.getState();
        const nodes = store.workspaces[corpusId]?.nodes ?? [];
        const claim = nodes.find((n) => n.id === claimPillId);
        if (!claim) continue;
        const selection = selectChainPieces(payload, claim.id);
        if (!selection) continue;
        const inputs = buildChainInputs(
          selection,
          { x: claim.x, y: claim.y },
          resolveComponent,
          nodes.filter((n) => n.origin !== "authored"),
        ).map((input) => ({ ...input, id: input.id ?? crypto.randomUUID() }));
        if (inputs.length > 0) {
          store.addNodes(corpusId, inputs);
          focusIds.push(...inputs.map((input) => input.id));
        }
      }
      window.setTimeout(() => {
        fitView({
          nodes: focusIds.map((id) => ({ id })),
          padding: 0.25,
          maxZoom: 1,
          duration: 500,
        });
      }, 80);
    },
    [corpusId, graph, fitView],
  );

  const runOperation = useCallback(
    async (request: RunRequest) => {
      const { operationType, label, hint, argumentIds, pillIds, authoredClaims } = request;
      if (argumentIds.length === 0 && !authoredClaims?.length && operationType !== "inquire")
        return;

      const ws = useWorkspaceStore.getState().workspaces[corpusId] ?? emptyWorkspace();
      const id = addResult(corpusId, {
        operation: operationType,
        label,
        argumentIds,
        sourcePillIds: pillIds ?? null,
        citationMap: {},
        payload: null,
        text: "",
        status: "running",
        reasoning: [],
        matchSignature: matchSignature(ws, argumentIds),
        ...resultPosition(ws, graph, request),
      });

      const controller = new AbortController();
      controllers.current.set(id, controller);

      let text = "";
      let payload: OperationResultPayload | null = null;
      const reasoning: string[] = [];
      let flushTimer: number | null = null;
      const flushStream = () => {
        flushTimer = null;
        updateResult(corpusId, id, { text, reasoning: [...reasoning] });
      };
      const scheduleFlush = () => {
        if (flushTimer === null) flushTimer = window.setTimeout(flushStream, STREAM_FLUSH_MS);
      };
      const settleStream = () => {
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushStream();
        }
      };

      try {
        const gen = streamAgent(
          corpusId,
          {
            messages: [{ role: "user", content: describeRequest(request) }],
            selected_argument_ids: argumentIds,
            authored_claims: authoredClaims,
            semantic_groups: ws.groups.map((g) => ({
              label: g.label,
              argument_ids: g.argumentIds,
            })),
            operation: operationType,
            hint,
            use_case: useCase,
          },
          controller.signal,
        );
        for await (const event of gen) {
          if (controller.signal.aborted) break;
          if (event.type === "reasoning") {
            reasoning.push(event.data.text);
            scheduleFlush();
          } else if (event.type === "citation_map") {
            const map: Record<string, CitationHandle> = {};
            for (const h of event.data.handles) map[h.handle] = h;
            updateResult(corpusId, id, { citationMap: map });
          } else if (event.type === "operation.result") {
            payload = event.data.payload;
            updateResult(corpusId, id, { payload });

            if (request.materializeChain && pillIds?.length) {
              materializeChains(pillIds, payload, id);
            }

            if (lensFromPayload(id, label, payload)) onStanceResult(id);
          } else if (event.type === "message.delta") {
            text += event.data.delta;
            scheduleFlush();
          } else if (event.type === "agent.done") {
            settleStream();
            updateResult(corpusId, id, {
              status: event.data.exit_reason === "error" ? "error" : "done",
            });
          } else if (event.type === "error") {
            settleStream();
            updateResult(corpusId, id, { status: "error" });
          }
        }
      } catch (err) {
        if (!(err instanceof Error && err.name === "AbortError")) {
          updateResult(corpusId, id, { status: "error" });
        }
      } finally {
        controllers.current.delete(id);
        const current = useWorkspaceStore
          .getState()
          .workspaces[corpusId]?.results.find((r) => r.id === id);
        if (current?.status === "running") {
          updateResult(corpusId, id, { status: payload ? "done" : "error" });
        }
      }
    },
    [addResult, updateResult, corpusId, graph, useCase, materializeChains, onStanceResult],
  );

  useEffect(() => {
    if (!queued) return;
    dequeueOperation();
    if (queued.corpusId !== corpusId) return;
    const groundsInSelection =
      queued.operationType === "inquire" && queued.argumentIds.length === 0;
    void runOperation(
      groundsInSelection ? { ...queued, argumentIds: selectedArgumentIds } : queued,
    );
  }, [queued, corpusId, dequeueOperation, runOperation, selectedArgumentIds]);

  return runOperation;
}
