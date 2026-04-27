import { useEffect, useMemo, useRef } from "react";
import type { EvidencePiece, EvidenceStance } from "@/lib/types";
import {
  useWorkspaceStore,
  type ManualEdge,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import { reweighHypotheses } from "./hypothesis-api";
import { pieceKey } from "./piece-key";
import {
  LINK_STANCE,
  allPieces,
  applyCuration,
  applyReweighToEvidence,
  applyReweighToWeigh,
  buildReweighBody,
  emptyEvents,
  hasEvents,
  withPieces,
  type LinkedComponent,
} from "./chain-sync";

const REWEIGH_DEBOUNCE_MS = 450;
const EMPTY_NODES: WorkspaceNode[] = [];
const EMPTY_RESULTS: WorkspaceResult[] = [];
const EMPTY_EDGES: ManualEdge[] = [];

interface ClaimSnapshot {
  present: Set<string>;
  links: Set<string>;
}

interface LinkOverlay {
  stances: Map<string, EvidenceStance>;
  targets: Map<string, LinkedComponent>;
}

function buildLinkOverlays(nodes: WorkspaceNode[], edges: ManualEdge[]): Map<string, LinkOverlay> {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const overlays = new Map<string, LinkOverlay>();
  for (const edge of edges) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) continue;
    const [claim, corpus] =
      source.origin === "authored" &&
      source.componentType === "claim" &&
      target.origin !== "authored"
        ? [source, target]
        : target.origin === "authored" &&
            target.componentType === "claim" &&
            source.origin !== "authored"
          ? [target, source]
          : [null, null];
    if (!claim || !corpus) continue;
    const stance = LINK_STANCE[edge.relation];
    if (!stance) continue;
    const overlay = overlays.get(claim.id) ?? { stances: new Map(), targets: new Map() };
    overlay.stances.set(corpus.componentId, stance);
    overlay.targets.set(corpus.componentId, {
      argumentId: corpus.argumentId,
      componentId: corpus.componentId,
      componentType: corpus.componentType,
      text: corpus.text,
    });
    overlays.set(claim.id, overlay);
  }
  return overlays;
}

export function useChainSync(corpusId: string) {
  const storeNodes = useWorkspaceStore((s) => s.workspaces[corpusId]?.nodes ?? EMPTY_NODES);
  const storeResults = useWorkspaceStore((s) => s.workspaces[corpusId]?.results ?? EMPTY_RESULTS);
  const manualEdges = useWorkspaceStore((s) => s.workspaces[corpusId]?.edges ?? EMPTY_EDGES);
  const updateResult = useWorkspaceStore((s) => s.updateResult);

  const snapshots = useRef(new Map<string, ClaimSnapshot>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const sequences = useRef(new Map<string, number>());

  const presentComponents = useMemo(() => {
    const present = new Set<string>();
    for (const node of storeNodes) {
      if (node.origin === "authored") continue;
      present.add(node.componentId);
      present.add(node.argumentId);
    }
    return present;
  }, [storeNodes]);

  const linkOverlays = useMemo(
    () => buildLinkOverlays(storeNodes, manualEdges),
    [storeNodes, manualEdges],
  );

  useEffect(() => {
    const active = timers.current;
    return () => {
      for (const timer of active.values()) clearTimeout(timer);
      active.clear();
    };
  }, []);

  useEffect(() => {
    const scheduleReweigh = (resultId: string) => {
      const existing = timers.current.get(resultId);
      if (existing) clearTimeout(existing);
      timers.current.set(
        resultId,
        setTimeout(async () => {
          timers.current.delete(resultId);
          const result = useWorkspaceStore
            .getState()
            .workspaces[corpusId]?.results.find((r) => r.id === resultId);
          const payload = result?.payload;
          if (!payload || (payload.type !== "evidence" && payload.type !== "weigh")) return;

          const claimInputs =
            payload.type === "evidence"
              ? [{ id: payload.hypothesis.id, text: payload.hypothesis.text }]
              : payload.hypotheses.map((h) => ({ id: h.id, text: h.text }));
          const piecesByClaim = new Map<string, EvidencePiece[]>(
            payload.type === "evidence"
              ? [[payload.hypothesis.id, allPieces(payload)]]
              : payload.hypotheses.map((h) => [h.id, allPieces(h)] as const),
          );

          const seq = (sequences.current.get(resultId) ?? 0) + 1;
          sequences.current.set(resultId, seq);
          try {
            const response = await reweighHypotheses(
              corpusId,
              buildReweighBody(claimInputs, piecesByClaim),
            );
            if (sequences.current.get(resultId) !== seq) return;
            const next =
              payload.type === "evidence"
                ? applyReweighToEvidence(
                    payload,
                    response.hypotheses.find((h) => h.id === payload.hypothesis.id) ??
                      response.hypotheses[0],
                  )
                : applyReweighToWeigh(payload, response.hypotheses);
            if (next) updateResult(corpusId, resultId, { payload: next });
          } catch {}
        }, REWEIGH_DEBOUNCE_MS),
      );
    };

    for (const result of storeResults) {
      const payload = result.payload;
      if (!payload || result.status === "running") continue;
      if (payload.type !== "evidence" && payload.type !== "weigh") continue;

      const claims =
        payload.type === "evidence"
          ? [{ id: payload.hypothesis.id, pieces: allPieces(payload) }]
          : payload.hypotheses.map((h) => ({ id: h.id, pieces: allPieces(h) }));

      let resultChanged = false;
      const curated = new Map<string, EvidencePiece[]>();

      for (const claim of claims) {
        const key = `${result.id}:${claim.id}`;
        const overlay = linkOverlays.get(claim.id);
        const tracked = new Set(claim.pieces.map(pieceKey));
        for (const key of overlay?.stances.keys() ?? []) tracked.add(key);
        const present = new Set([...tracked].filter((key) => presentComponents.has(key)));
        const links = new Set(overlay?.stances.keys() ?? []);

        const previous = snapshots.current.get(key);
        snapshots.current.set(key, { present, links });

        const events = emptyEvents();
        if (previous) {
          for (const key of previous.present) {
            if (!present.has(key)) events.removedKeys.add(key);
          }
          for (const key of present) {
            if (!previous.present.has(key)) events.restoredKeys.add(key);
          }
          for (const key of previous.links) {
            if (!links.has(key)) events.clearedLinkKeys.add(key);
          }
        }
        if (overlay) {
          events.linkStances = overlay.stances;
          events.linkTargets = overlay.targets;
        }
        if (!hasEvents(events)) continue;

        const { pieces, changed } = applyCuration(claim.pieces, events);
        if (changed) {
          curated.set(claim.id, pieces);
          resultChanged = true;
        }
      }

      if (!resultChanged) continue;

      const nextPayload =
        payload.type === "evidence"
          ? withPieces(payload, curated.get(payload.hypothesis.id) ?? allPieces(payload))
          : {
              ...payload,
              hypotheses: payload.hypotheses.map((h) => {
                const pieces = curated.get(h.id);
                return pieces ? withPieces(h, pieces) : h;
              }),
            };
      updateResult(corpusId, result.id, { payload: nextPayload });
      scheduleReweigh(result.id);
    }
  }, [storeResults, presentComponents, linkOverlays, corpusId, updateResult]);
}
