import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isStancePayload } from "@/lib/evidence";
import type { ToulminComponentType } from "@/lib/types";
import { useWorkspaceStore, type WorkspaceNode } from "@/stores/workspace-store";
import type { CanvasNode } from "../canvas-node";
import { latestClaimStats, type ClaimStats } from "../claim-stats";
import type { ToulminPillNode } from "../ToulminPill";
import { balanceResultPayload, type BalanceNode } from "./apply";
import type { BalanceFlash, BalanceOverlayCenter } from "./BalanceOverlay";
import {
  DRAWER_GAP,
  DRAWER_HALF_WIDTH,
  resolveAction,
  resolveDrop,
  type BalanceAction,
  type BalanceHit,
} from "./basin";

const BALANCEABLE_EVIDENCE_TYPES = new Set<ToulminComponentType>([
  "grounds",
  "backing",
  "rebuttal",
  "claim",
]);

const DOCK_SLOT_W = 184;
const DOCK_SLOT_H = 30;
const DOCK_GAP_X = 10;
const DOCK_GAP_Y = 8;
const DOCK_BAR_CLEARANCE = 20;

interface Dock {
  claimId: string;
  zone: "support" | "oppose";
}

interface Basin {
  claimId: string;
  x: number;
  y: number;
  halfHeight: number;
}

function isBalanceableNode(node: CanvasNode): node is ToulminPillNode {
  return node.type === "toulminPill" && BALANCEABLE_EVIDENCE_TYPES.has(node.data.componentType);
}

function claimBasins(nodes: WorkspaceNode[], stats: Map<string, ClaimStats>): Basin[] {
  return nodes
    .filter((n) => n.origin === "authored" && n.componentType === "claim" && stats.has(n.id))
    .map((n) => ({ claimId: n.id, x: n.x + 124, y: n.y + 60, halfHeight: 60 }));
}

function dockedZone(
  node: WorkspaceNode,
  basins: Basin[],
  stats: Map<string, ClaimStats>,
): Dock | null {
  const hit = resolveDrop({ x: node.x + 92, y: node.y + DOCK_SLOT_H / 2 }, basins);
  if (!hit || hit.zone === "neutral") return null;
  const stance = stats.get(hit.claimId)?.stances.get(node.componentId);
  const matches = stance === (hit.zone === "support" ? "support" : "attack");
  return matches ? { claimId: hit.claimId, zone: hit.zone } : null;
}

export function useBalanceMode(
  corpusId: string,
  nodes: CanvasNode[],
  storeNodes: WorkspaceNode[],
  claimStats: Map<string, ClaimStats>,
) {
  const moveNode = useWorkspaceStore((s) => s.moveNode);
  const curateResult = useWorkspaceStore((s) => s.curateResult);

  const [balanceMode, setBalanceMode] = useState(false);
  const [balanceDragging, setBalanceDragging] = useState(false);
  const [balanceActive, setBalanceActive] = useState<BalanceHit | null>(null);
  const [balanceFlash, setBalanceFlash] = useState<BalanceFlash | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const claimCenters = useMemo<BalanceOverlayCenter[]>(() => {
    if (!balanceMode) return [];
    const centers: BalanceOverlayCenter[] = [];
    for (const n of nodes) {
      if (n.type !== "authoredClaim") continue;
      const stat = claimStats.get(n.id);
      if (!stat) continue;
      const w = n.measured?.width ?? 248;
      const h = n.measured?.height ?? 120;
      centers.push({
        claimId: n.id,
        x: n.position.x + w / 2,
        y: n.position.y + h / 2,
        halfHeight: h / 2,
        supportCount: stat.supportCount,
        attackCount: stat.attackCount,
      });
    }
    return centers;
  }, [balanceMode, nodes, claimStats]);

  const balanceCentersForResolve = useMemo(
    () =>
      claimCenters.map((c) => ({ claimId: c.claimId, x: c.x, y: c.y, halfHeight: c.halfHeight })),
    [claimCenters],
  );

  const balanceDockZones = useMemo(() => {
    const zones = new Map<string, "support" | "oppose">();
    if (!balanceMode) return zones;
    const centers = claimBasins(storeNodes, claimStats);
    if (centers.length === 0) return zones;
    for (const n of storeNodes) {
      if (n.origin === "authored" || !BALANCEABLE_EVIDENCE_TYPES.has(n.componentType)) continue;
      const dock = dockedZone(n, centers, claimStats);
      if (dock) zones.set(n.id, dock.zone);
    }
    return zones;
  }, [balanceMode, storeNodes, claimStats]);

  const tidyDrawers = useCallback(
    (forced?: Dock & { nodeId: string }) => {
      const ws = useWorkspaceStore.getState().workspaces[corpusId];
      if (!ws) return;
      const stats = latestClaimStats(ws.results);
      const centers = claimBasins(ws.nodes, stats);
      if (centers.length === 0) return;
      const groups = new Map<string, string[]>();
      for (const n of ws.nodes) {
        if (n.origin === "authored" || !BALANCEABLE_EVIDENCE_TYPES.has(n.componentType)) continue;
        const dock = forced?.nodeId === n.id ? forced : dockedZone(n, centers, stats);
        if (!dock) continue;
        const key = `${dock.claimId}|${dock.zone}`;
        const list = groups.get(key) ?? [];
        list.push(n.id);
        groups.set(key, list);
      }
      const perRow = Math.max(
        1,
        Math.floor((2 * DRAWER_HALF_WIDTH + DOCK_GAP_X) / (DOCK_SLOT_W + DOCK_GAP_X)),
      );
      const centerById = new Map(centers.map((c) => [c.claimId, c]));
      for (const [key, ids] of groups) {
        const [claimId, zone] = key.split("|");
        const center = centerById.get(claimId);
        if (!center) continue;
        const mouth = center.halfHeight + DRAWER_GAP;
        const dir = zone === "support" ? -1 : 1;
        ids.forEach((id, i) => {
          const row = Math.floor(i / perRow);
          const col = i % perRow;
          const rowCount = Math.min(perRow, ids.length - row * perRow);
          const rowWidth = rowCount * DOCK_SLOT_W + (rowCount - 1) * DOCK_GAP_X;
          const x = center.x - rowWidth / 2 + col * (DOCK_SLOT_W + DOCK_GAP_X);
          const yCenter =
            center.y +
            dir * (mouth + DOCK_BAR_CLEARANCE + DOCK_SLOT_H / 2 + row * (DOCK_SLOT_H + DOCK_GAP_Y));
          moveNode(corpusId, id, x, yCenter - DOCK_SLOT_H / 2);
        });
      }
    },
    [corpusId, moveNode],
  );

  const dropPoint = useCallback((node: CanvasNode) => {
    const w = node.measured?.width ?? 204;
    const h = node.measured?.height ?? 80;
    return { x: node.position.x + w / 2, y: node.position.y + h / 2 };
  }, []);

  const commitBalance = useCallback(
    (node: BalanceNode, action: BalanceAction) => {
      const assigned = action.kind === "assign" ? action : null;
      const currentResults = () => useWorkspaceStore.getState().workspaces[corpusId]?.results ?? [];
      const assignedStats = () =>
        assigned ? latestClaimStats(currentResults()).get(assigned.claimId) : undefined;

      const before = assignedStats();
      let changed = false;
      for (const { id, payload } of currentResults()) {
        if (!isStancePayload(payload)) continue;
        const claimId = assigned?.claimId ?? null;
        const stance = assigned?.stance ?? "neutral";
        const curated = balanceResultPayload(payload, node, claimId, stance);
        if (curated === payload) continue;
        curateResult(corpusId, id, curated);
        changed = true;
      }
      const after = assignedStats();
      if (!changed || !after || !assigned) return;

      const margin = (stats: ClaimStats | undefined) =>
        stats ? stats.supportCount - stats.attackCount : 0;
      setBalanceFlash({
        claimId: assigned.claimId,
        supportCount: after.supportCount,
        attackCount: after.attackCount,
        delta: margin(after) - margin(before),
      });
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => setBalanceFlash(null), 2400);
    },
    [corpusId, curateResult],
  );

  const balanceDragFromBasinRef = useRef(false);

  useEffect(
    () => () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    },
    [],
  );

  const onNodeDragStart = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (balanceMode && isBalanceableNode(node)) {
        balanceDragFromBasinRef.current =
          resolveDrop(dropPoint(node), balanceCentersForResolve) !== null;
        setBalanceDragging(true);
      }
    },
    [balanceMode, dropPoint, balanceCentersForResolve],
  );

  const onNodeDrag = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (!balanceMode || !isBalanceableNode(node)) return;
      setBalanceActive(resolveDrop(dropPoint(node), balanceCentersForResolve));
    },
    [balanceMode, dropPoint, balanceCentersForResolve],
  );

  const onNodeDragStop = useCallback(
    (_: unknown, node: CanvasNode) => {
      if (!balanceMode || !isBalanceableNode(node)) return;
      const hit = resolveDrop(dropPoint(node), balanceCentersForResolve);
      const action = resolveAction(hit, balanceDragFromBasinRef.current);
      if (action)
        commitBalance(
          {
            argumentId: node.data.argumentId,
            componentId: node.data.componentId,
            componentType: node.data.componentType,
            text: node.data.text,
          },
          action,
        );
      if (action?.kind === "assign" && hit && hit.zone !== "neutral") {
        tidyDrawers({
          nodeId: node.id,
          claimId: hit.claimId,
          zone: hit.zone === "support" ? "support" : "oppose",
        });
      } else {
        moveNode(corpusId, node.id, node.position.x, node.position.y);
        tidyDrawers();
      }
      setBalanceActive(null);
      setBalanceDragging(false);
      balanceDragFromBasinRef.current = false;
    },
    [
      moveNode,
      corpusId,
      balanceMode,
      dropPoint,
      balanceCentersForResolve,
      commitBalance,
      tidyDrawers,
    ],
  );

  return {
    balanceMode,
    toggleBalance: () => setBalanceMode((enabled) => !enabled),
    balanceOverlay: {
      centers: claimCenters,
      active: balanceActive,
      dragging: balanceDragging,
      flash: balanceFlash,
    },
    balanceDockZones,
    onNodeDragStart,
    onNodeDrag,
    onNodeDragStop,
  };
}
