import { useEffect } from "react";
import { isTyping } from "@/lib/keyboard";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function useCanvasShortcuts(corpusId: string, removeSelection: () => void) {
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTyping(event)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(corpusId);
        else undo(corpusId);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        removeSelection();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [corpusId, undo, redo, removeSelection]);
}
