import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OnSelectionChangeParams } from "@xyflow/react";
import { lensFromPayload, useLensStore } from "@/stores/lens-store";
import { useSelectionStore } from "@/stores/selection-store";
import type { WorkspaceResult } from "@/stores/workspace-store";
import type { ArgumentFlowNode } from "./ArgumentNode";
import type { CanvasNode } from "./canvas-node";
import type { ResultFlowNode } from "./ResultNode";
import type { ToulminPillNode } from "./ToulminPill";

const STANCE_PAYLOADS = new Set(["evidence", "weigh", "impact"]);

const isPill = (n: CanvasNode): n is ToulminPillNode => n.type === "toulminPill";
const isArgument = (n: CanvasNode): n is ArgumentFlowNode => n.type === "argumentNode";
const isStanceResult = (n: CanvasNode): n is ResultFlowNode =>
  n.type === "resultNode" && STANCE_PAYLOADS.has(n.data.payload?.type ?? "");

export function useCanvasSelection(nodes: CanvasNode[], results: WorkspaceResult[]) {
  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const setSelectedComponentIds = useSelectionStore((s) => s.setSelectedComponentIds);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const setLens = useLensStore((s) => s.setLens);
  const [lensResultId, setLensResultId] = useState<string | null>(null);
  const hadSelection = useRef(false);

  const lensResult = results.find((r) => r.id === lensResultId);
  const label = lensResult?.label ?? "";
  const payload = lensResult?.payload ?? null;
  useEffect(() => {
    setLens(lensResultId && payload ? lensFromPayload(lensResultId, label, payload) : null);
  }, [lensResultId, label, payload, setLens]);

  useEffect(() => () => setLens(null), [setLens]);

  const onSelectionChange = useCallback(
    (selection: OnSelectionChangeParams) => {
      const chosen = selection.nodes as CanvasNode[];
      setLensResultId(chosen.find(isStanceResult)?.id ?? null);

      const pills = chosen.filter(isPill);
      const related = [...pills, ...chosen.filter(isArgument)];
      if (related.length === 0) {
        if (hadSelection.current) clearSelection();
        hadSelection.current = false;
        return;
      }
      hadSelection.current = true;
      selectArguments([...new Set(related.map((n) => n.data.argumentId))]);
      setSelectedComponentIds(pills.map((n) => n.data.componentId));
    },
    [selectArguments, setSelectedComponentIds, clearSelection],
  );

  const selected = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const selectedArgumentIds = useMemo(
    () => [...new Set(selected.filter(isPill).map((n) => n.data.argumentId))],
    [selected],
  );

  return { selected, selectedArgumentIds, onSelectionChange, showLens: setLensResultId };
}
