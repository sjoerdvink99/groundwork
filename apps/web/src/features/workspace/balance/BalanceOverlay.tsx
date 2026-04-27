import { ViewportPortal } from "@xyflow/react";
import { useZoomTier } from "../zoom-tier";
import { DRAWER_DEPTH, DRAWER_GAP, DRAWER_HALF_WIDTH, type BalanceHit } from "./basin";

export interface BalanceOverlayCenter {
  claimId: string;
  x: number;
  y: number;
  halfHeight: number;
  supportCount: number;
  attackCount: number;
}

export interface BalanceFlash {
  claimId: string;
  supportCount: number;
  attackCount: number;
  delta: number;
}

interface Props {
  centers: BalanceOverlayCenter[];
  active: BalanceHit | null;
  dragging: boolean;
  flash: BalanceFlash | null;
}

const SUPPORT = "var(--color-backing)";
const OPPOSE = "var(--color-rebuttal)";
const NEUTRAL = "var(--color-qualifier)";
const REST_HEIGHT = 8;
const FULL_WIDTH = DRAWER_HALF_WIDTH * 2;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

function barWidth(count: number): number {
  if (count <= 0) return 28;
  return Math.min(FULL_WIDTH - 24, 44 + count * 26);
}

function Drawer({
  side,
  count,
  halfHeight,
  dragging,
  isActive,
}: {
  side: "support" | "oppose";
  count: number;
  halfHeight: number;
  dragging: boolean;
  isActive: boolean;
}) {
  const color = side === "support" ? SUPPORT : OPPOSE;
  const mouth = halfHeight + DRAWER_GAP;
  const depth = dragging ? DRAWER_DEPTH : REST_HEIGHT;
  const width = dragging ? FULL_WIDTH : barWidth(count);
  const top = side === "support" ? -(mouth + depth) : mouth;
  const label = side === "support" ? "Supports" : "Opposes";
  return (
    <div
      className="absolute -translate-x-1/2 rounded-2xl"
      style={{
        left: 0,
        top,
        width,
        height: depth,
        background: dragging
          ? `color-mix(in oklch, ${color} ${isActive ? 22 : 10}%, transparent)`
          : color,
        border: dragging
          ? `1.5px solid color-mix(in oklch, ${color} ${isActive ? 95 : 42}%, transparent)`
          : "1.5px solid transparent",
        boxShadow: dragging ? "none" : `0 1px 3px color-mix(in oklch, ${color} 45%, transparent)`,
        transition: `top 0.28s ${EASE}, width 0.28s ${EASE}, height 0.28s ${EASE}, background 0.15s ease, border-color 0.15s ease`,
      }}
    >
      {dragging && (
        <span
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.08em]"
          style={{
            color,
            opacity: isActive ? 1 : 0.65,
            top: side === "support" ? 9 : undefined,
            bottom: side === "oppose" ? 9 : undefined,
            transition: "opacity 0.15s ease",
          }}
        >
          {label} · {count}
        </span>
      )}
      {!dragging && (
        <span
          className="absolute top-1/2 -translate-y-1/2 rounded-full bg-card px-1.5 py-px text-[10px] font-bold tabular-nums shadow-sm"
          style={{
            left: width + 6,
            color,
            border: `1px solid color-mix(in oklch, ${color} 40%, transparent)`,
          }}
        >
          {count}
        </span>
      )}
    </div>
  );
}

function NeutralBand({ halfHeight, isActive }: { halfHeight: number; isActive: boolean }) {
  const inner = halfHeight + DRAWER_GAP;
  return (
    <div
      className="absolute -translate-x-1/2 rounded-2xl"
      style={{
        left: 0,
        top: -inner,
        width: FULL_WIDTH,
        height: 2 * inner,
        background: `color-mix(in oklch, ${NEUTRAL} ${isActive ? 16 : 5}%, transparent)`,
        border: `1.5px dashed color-mix(in oklch, ${NEUTRAL} ${isActive ? 75 : 30}%, transparent)`,
        transition: "background 0.15s ease, border-color 0.15s ease",
      }}
    >
      <span
        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 whitespace-nowrap text-[9px] font-bold uppercase tracking-[0.08em]"
        style={{ color: NEUTRAL, opacity: isActive ? 1 : 0.55 }}
      >
        Set aside
      </span>
    </div>
  );
}

function DeltaChip({ flash, top }: { flash: BalanceFlash; top: number }) {
  const up = flash.delta >= 0;
  const color =
    flash.supportCount === flash.attackCount
      ? "var(--color-warrant)"
      : flash.supportCount > flash.attackCount
        ? SUPPORT
        : OPPOSE;
  return (
    <div
      className="gw-fade-up absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border bg-card px-2 py-0.5 text-[11px] font-bold shadow-md"
      style={{ top, borderColor: `color-mix(in oklch, ${color} 50%, transparent)` }}
    >
      <span style={{ color }}>
        {up ? "▲" : "▼"} +{flash.supportCount} / −{flash.attackCount}
      </span>
    </div>
  );
}

export function BalanceOverlay({ centers, active, dragging, flash }: Props) {
  const tier = useZoomTier();
  if (tier === "overview") return null;
  return (
    <ViewportPortal>
      <div style={{ position: "absolute", left: 0, top: 0, zIndex: -1 }}>
        {centers.map((center) => {
          const activeHere = active?.claimId === center.claimId;
          return (
            <div
              key={center.claimId}
              className="pointer-events-none absolute"
              style={{ left: center.x, top: center.y }}
            >
              {dragging && (
                <NeutralBand
                  halfHeight={center.halfHeight}
                  isActive={activeHere && active.zone === "neutral"}
                />
              )}
              <Drawer
                side="support"
                count={center.supportCount}
                halfHeight={center.halfHeight}
                dragging={dragging}
                isActive={activeHere && active.zone === "support"}
              />
              <Drawer
                side="oppose"
                count={center.attackCount}
                halfHeight={center.halfHeight}
                dragging={dragging}
                isActive={activeHere && active.zone === "oppose"}
              />
              {flash?.claimId === center.claimId && (
                <DeltaChip
                  flash={flash}
                  top={
                    -(center.halfHeight + DRAWER_GAP + (dragging ? DRAWER_DEPTH : REST_HEIGHT) + 26)
                  }
                />
              )}
            </div>
          );
        })}
      </div>
    </ViewportPortal>
  );
}
