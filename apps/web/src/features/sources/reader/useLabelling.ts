import { useCallback, useEffect, useState, type RefObject } from "react";
import type { ReaderComponent } from "@/lib/types";
import { selectedSpan, type SourceSpan } from "./selection";

interface Place {
  key: string;
  left: number;
  top: number;
}

export type LabelFocus = Place &
  ({ kind: "selection"; span: SourceSpan | null } | { kind: "label"; component: ReaderComponent });

const GAP = 8;

function placeBelow(box: DOMRect, text: HTMLElement): Place {
  const frame = text.getBoundingClientRect();
  const left = box.left + box.width / 2 - frame.left;
  const top = box.bottom - frame.top + GAP;
  return { key: `${left}:${top}`, left, top };
}

export function useLabelling(textRef: RefObject<HTMLDivElement | null>) {
  const [focus, setFocus] = useState<LabelFocus | null>(null);
  const close = useCallback(() => setFocus(null), []);

  const openLabel = useCallback(
    (component: ReaderComponent, mark: HTMLElement) => {
      const text = textRef.current;
      if (!text) return;
      setFocus({
        kind: "label",
        component,
        ...placeBelow(mark.getBoundingClientRect(), text),
      });
    },
    [textRef],
  );

  useEffect(() => {
    function readSelection() {
      const text = textRef.current;
      const selection = window.getSelection();
      if (!text || !selection || selection.isCollapsed || !selection.toString().trim()) return;
      const range = selection.getRangeAt(0);
      if (!text.contains(range.startContainer)) return;
      setFocus({
        kind: "selection",
        span: selectedSpan(range),
        ...placeBelow(range.getBoundingClientRect(), text),
      });
    }

    let pending = 0;
    function onPointerUp() {
      window.clearTimeout(pending);
      pending = window.setTimeout(readSelection);
    }

    document.addEventListener("pointerup", onPointerUp);
    return () => {
      window.clearTimeout(pending);
      document.removeEventListener("pointerup", onPointerUp);
    };
  }, [textRef]);

  return { focus, openLabel, close };
}
