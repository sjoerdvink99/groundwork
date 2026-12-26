import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { CanvasNode } from "./canvas-node";
import type { Point } from "./relayout";

export type PlaceNodes = (positions: Map<string, Point>) => void;
export type AnimatePositions = (
  targets: Map<string, Point>,
  duration: number,
  onDone?: () => void,
) => void;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

export function useNodeAnimation(setNodes: Dispatch<SetStateAction<CanvasNode[]>>) {
  const frame = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const place = useCallback<PlaceNodes>(
    (positions) =>
      setNodes((nodes) =>
        nodes.map((node) => {
          const position = positions.get(node.id);
          return position ? { ...node, position } : node;
        }),
      ),
    [setNodes],
  );

  const animate = useCallback<AnimatePositions>(
    (targets, duration, onDone) => {
      cancel();
      const start = performance.now();
      const origins = new Map<string, Point>();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = easeOut(progress);
        setNodes((nodes) =>
          nodes.map((node) => {
            const to = targets.get(node.id);
            if (!to) return node;
            const from = origins.get(node.id) ?? { ...node.position };
            origins.set(node.id, from);
            const position = {
              x: from.x + (to.x - from.x) * eased,
              y: from.y + (to.y - from.y) * eased,
            };
            return { ...node, position };
          }),
        );
        if (progress < 1) {
          frame.current = requestAnimationFrame(step);
          return;
        }
        frame.current = null;
        onDone?.();
      };
      frame.current = requestAnimationFrame(step);
    },
    [cancel, setNodes],
  );

  return { animate, place };
}
