import { useEffect, useMemo, useRef, useState } from "react";
import { claimsOf, isStancePayload, pieceKey, withClaimPieces } from "@/lib/evidence";
import type { EvidenceStance } from "@/lib/types";
import {
  useWorkspaceStore,
  type ManualEdge,
  type WorkspaceNode,
  type WorkspaceResult,
} from "@/stores/workspace-store";
import { LINK_STANCE, applyCuration, emptyEvents, type LinkedComponent } from "./chain-sync";

const EMPTY_NODES: WorkspaceNode[] = [];
const EMPTY_RESULTS: WorkspaceResult[] = [];
const EMPTY_EDGES: ManualEdge[] = [];

interface ClaimSnapshot {
  present: Set<string>;
  links: Map<string, EvidenceStance>;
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
  const restores = useWorkspaceStore((s) => s.histories[corpusId]?.restores ?? 0);
  const followCuration = useWorkspaceStore((s) => s.followCuration);

  const snapshots = useRef(new Map<string, ClaimSnapshot>());
  const seenRestores = useRef(restores);
  const [restoredResults] = useState(() => new Set(storeResults.map((r) => r.id)));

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
    const restored = seenRestores.current !== restores;
    seenRestores.current = restores;
    for (const result of storeResults) {
      if (!isStancePayload(result.payload)) continue;

      let next = result.payload;
      for (const claim of claimsOf(result.payload)) {
        const snapshotKey = `${result.id}:${claim.id}`;
        const overlay = linkOverlays.get(claim.id);
        const links = overlay?.stances ?? new Map<string, EvidenceStance>();
        const tracked = [...claim.pieces.map(pieceKey), ...links.keys()];
        const present = new Set(tracked.filter((key) => presentComponents.has(key)));

        const previous = snapshots.current.get(snapshotKey);
        snapshots.current.set(snapshotKey, { present, links });
        if (restored || (!previous && restoredResults.has(result.id))) continue;

        const events = emptyEvents();
        for (const [key, stance] of links) {
          if (previous?.links.get(key) !== stance) events.linkStances.set(key, stance);
        }
        if (overlay) events.linkTargets = overlay.targets;
        if (previous) {
          for (const key of previous.present) {
            if (!present.has(key)) events.removedKeys.add(key);
          }
          for (const key of present) {
            if (!previous.present.has(key)) events.restoredKeys.add(key);
          }
          for (const key of previous.links.keys()) {
            if (!links.has(key)) events.clearedLinkKeys.add(key);
          }
        }

        const { pieces, changed } = applyCuration(claim.pieces, events);
        if (changed) next = withClaimPieces(next, claim.id, pieces);
      }

      if (next !== result.payload) followCuration(corpusId, result.id, next);
    }
  }, [
    storeResults,
    presentComponents,
    linkOverlays,
    corpusId,
    restores,
    followCuration,
    restoredResults,
  ]);
}
