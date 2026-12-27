import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import { useAddLabel, useRemoveLabel } from "@/features/corpus/api";
import { TOULMIN_COLORS } from "@/lib/colors";
import { TOULMIN_COMPONENT_ORDER } from "@/lib/constants";
import type { DocumentReader, ReaderComponent, ToulminComponentType } from "@/lib/types";
import { claimsFor, type SourceSpan } from "./selection";
import type { LabelFocus } from "./useLabelling";

const WIDTH = 336;

interface AddProps {
  corpusId: string;
  reader: DocumentReader;
  span: SourceSpan;
  onDone: () => void;
}

function AddLabel({ corpusId, reader, span, onDone }: AddProps) {
  const [kind, setKind] = useState<ToulminComponentType | null>(null);
  const { mutate, isPending, error } = useAddLabel(corpusId, reader.document_id);

  function save(label: ToulminComponentType, argumentId: string | null) {
    mutate({ kind: label, argument_id: argumentId, ...span }, { onSuccess: onDone });
  }

  function choose(label: ToulminComponentType) {
    if (label === "claim") save(label, null);
    else setKind(label);
  }

  return (
    <div aria-busy={isPending}>
      {kind === null ? (
        <KindPicker disabled={isPending} onPick={choose} />
      ) : (
        <ClaimPicker
          kind={kind}
          reader={reader}
          span={span}
          disabled={isPending}
          onBack={() => setKind(null)}
          onPick={(argumentId) => save(kind, argumentId)}
        />
      )}
      {isPending && <Saving />}
      {error && <Problem>{error.message}</Problem>}
    </div>
  );
}

interface KindPickerProps {
  disabled: boolean;
  onPick: (kind: ToulminComponentType) => void;
}

function KindPicker({ disabled, onPick }: KindPickerProps) {
  return (
    <>
      <p className="px-3 pt-2.5 text-[11px] text-muted-foreground">Label this text as</p>
      <div className="grid grid-cols-3 gap-1 p-2">
        {TOULMIN_COMPONENT_ORDER.map((kind) => (
          <button
            key={kind}
            type="button"
            disabled={disabled}
            onClick={() => onPick(kind)}
            className="flex h-8 items-center gap-2 rounded-md px-2 text-[12px] capitalize transition-colors hover:bg-accent disabled:opacity-50"
          >
            <KindMark type={kind} size={13} color={TOULMIN_COLORS[kind]} />
            {kind}
          </button>
        ))}
      </div>
    </>
  );
}

interface ClaimPickerProps {
  kind: ToulminComponentType;
  reader: DocumentReader;
  span: SourceSpan;
  disabled: boolean;
  onBack: () => void;
  onPick: (argumentId: string) => void;
}

function ClaimPicker({ kind, reader, span, disabled, onBack, onPick }: ClaimPickerProps) {
  const claims = claimsFor(kind, reader.passages, span);
  return (
    <>
      <div className="flex items-center gap-1.5 border-b px-2 py-1.5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Choose another label"
          className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ArrowLeft size={13} />
        </button>
        <KindMark type={kind} size={12} color={TOULMIN_COLORS[kind]} />
        <p className="text-[11px] text-muted-foreground">Attach to a claim, nearest first</p>
      </div>
      {claims.length === 0 ? (
        <p className="px-3 py-3 text-[12px] leading-relaxed text-muted-foreground">
          {kind === "backing"
            ? "Backing supports a warrant, and no argument here has one yet. Label a warrant first."
            : "This document has no claims yet. Label a claim first."}
        </p>
      ) : (
        <ul className="gw-scroll-tight max-h-60 overflow-y-auto p-1">
          {claims.map(({ argument_id: argumentId, claim }) => (
            <li key={argumentId}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(argumentId)}
                title={claim}
                className="w-full rounded-md px-2 py-1.5 text-left text-[12px] leading-snug transition-colors hover:bg-accent disabled:opacity-50"
              >
                <span className="line-clamp-2">{claim}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface ExistingProps {
  corpusId: string;
  reader: DocumentReader;
  component: ReaderComponent;
  onDone: () => void;
}

function ExistingLabel({ corpusId, reader, component, onDone }: ExistingProps) {
  const { mutate, isPending, error } = useRemoveLabel(corpusId, reader.document_id);
  const { component_type: kind, argument_id: argumentId, id } = component;
  const attached = reader.components.filter(
    (other) => kind === "claim" && other.argument_id === argumentId && other.id !== id,
  ).length;

  return (
    <div aria-busy={isPending}>
      <div className="flex items-center gap-2 py-2 pl-3 pr-2">
        <KindMark type={kind} size={13} color={TOULMIN_COLORS[kind]} />
        <p className="flex-1 text-[12px]">
          <span className="font-medium capitalize">{kind}</span>
          <span className="text-muted-foreground"> added by analyst</span>
        </p>
        <button
          type="button"
          disabled={isPending}
          onClick={() => mutate(id, { onSuccess: onDone })}
          className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
        >
          <Trash2 size={12} />
          Remove
        </button>
      </div>
      {attached > 0 && (
        <p className="border-t px-3 py-2 text-[11px] text-muted-foreground">
          {attached === 1
            ? "Removing this claim also removes the label attached to it."
            : `Removing this claim also removes the ${attached} labels attached to it.`}
        </p>
      )}
      {error && <Problem>{error.message}</Problem>}
    </div>
  );
}

function Saving() {
  return (
    <p className="flex items-center gap-1.5 border-t px-3 py-2 text-[11px] text-muted-foreground">
      <Loader2 size={11} className="animate-spin" />
      Saving the label
    </p>
  );
}

function Problem({ children }: { children: string }) {
  return (
    <p role="alert" className="border-t px-3 py-2 text-[11px] leading-relaxed text-destructive">
      {children}
    </p>
  );
}

interface Props {
  corpusId: string;
  reader: DocumentReader;
  focus: LabelFocus;
  onClose: () => void;
}

export function LabelPopover({ corpusId, reader, focus, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const dismiss = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    onClose();
  }, [onClose]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    const keepVisible = new ResizeObserver(() => {
      panel.scrollIntoView({ block: "nearest" });
      if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    });
    keepVisible.observe(panel);

    function onPointerDown(event: PointerEvent) {
      if (!panel?.contains(event.target as Node)) onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      dismiss();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, { capture: true });
    return () => {
      keepVisible.disconnect();
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, { capture: true });
    };
  }, [onClose, dismiss]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={focus.kind === "selection" ? "Label the selected text" : "Label"}
      tabIndex={-1}
      style={{
        width: WIDTH,
        top: focus.top,
        left: `clamp(0px, ${focus.left - WIDTH / 2}px, calc(100% - ${WIDTH}px))`,
      }}
      className="gw-fade-up absolute z-10 overflow-hidden rounded-lg border bg-card text-foreground shadow-lg outline-none"
    >
      {focus.kind === "label" && (
        <ExistingLabel
          corpusId={corpusId}
          reader={reader}
          component={focus.component}
          onDone={dismiss}
        />
      )}
      {focus.kind === "selection" && focus.span && (
        <AddLabel corpusId={corpusId} reader={reader} span={focus.span} onDone={dismiss} />
      )}
      {focus.kind === "selection" && !focus.span && (
        <p className="px-3 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
          Select text inside one paragraph to label it.
        </p>
      )}
    </div>
  );
}
