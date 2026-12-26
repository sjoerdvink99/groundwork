import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SquarePlus } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import type { AuthoredKind } from "@/stores/workspace-store";
import { AUTHORED_KIND_DEFS } from "./authored-kinds";
import { useAddAuthored } from "./useAddAuthored";

interface Props {
  corpusId: string;
  buttonClass: string;
}

export function AddNodeMenu({ corpusId, buttonClass }: Props) {
  const addAuthored = useAddAuthored(corpusId);
  const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const open = anchor !== null;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setAnchor(null);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setAnchor(null);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    if (open) {
      setAnchor(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setAnchor({ left: rect.left, bottom: window.innerHeight - rect.top + 6 });
  }

  function add(kind: AuthoredKind) {
    setAnchor(null);
    addAuthored(kind);
  }

  return (
    <>
      <button ref={buttonRef} onClick={toggle} title="Add node" className={buttonClass}>
        <SquarePlus size={12} />
      </button>
      {anchor &&
        createPortal(
          <div
            ref={menuRef}
            style={{ position: "fixed", left: anchor.left, bottom: anchor.bottom, zIndex: 9999 }}
            className="w-[148px] overflow-hidden rounded-lg border bg-popover py-1 shadow-xl"
          >
            {AUTHORED_KIND_DEFS.map(({ kind, label, title }) => (
              <button
                key={kind}
                onClick={() => add(kind)}
                title={title}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-foreground transition-colors hover:bg-accent"
              >
                <KindMark type={kind} size={13} />
                {label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
