import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Sparkles, X } from "lucide-react";
import type { ToulminComponentType } from "@/lib/types";
import { useDraftComponent, type DraftContextItem } from "./draft-api";

interface Props {
  kind: ToulminComponentType;
  label: string;
  text: string;
  placeholder: string;
  context: DraftContextItem[];
  editing: boolean;
  readClassName: string;
  onEditingChange: (editing: boolean) => void;
  onChangeText: (text: string) => void;
}

function focusOnceVisible(element: HTMLElement): () => void {
  let frame = 0;
  const attempt = () => {
    element.focus({ preventScroll: true });
    if (document.activeElement !== element) frame = requestAnimationFrame(attempt);
  };
  attempt();
  return () => cancelAnimationFrame(frame);
}

function keepFocus(e: React.MouseEvent) {
  e.preventDefault();
  e.stopPropagation();
}

export function AuthoredText({
  kind,
  label,
  text,
  placeholder,
  context,
  editing,
  readClassName,
  onEditingChange,
  onChangeText,
}: Props) {
  const [draft, setDraft] = useState(text);
  const [suggestion, setSuggestion] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const { mutate, reset, isPending, error } = useDraftComponent();
  const seeded = draft.trim().length > 0;

  useEffect(() => {
    if (editing) return ref.current ? focusOnceVisible(ref.current) : undefined;
    setSuggestion("");
    reset();
  }, [editing, reset]);

  useEffect(() => {
    if (!editing) setDraft(text);
  }, [text, editing]);

  function commit() {
    const next = draft.trim();
    onEditingChange(false);
    if (next && next !== text) onChangeText(next);
    else setDraft(text);
  }

  function requestDraft() {
    if (!seeded || isPending) return;
    setSuggestion("");
    mutate({ kind, seed: draft.trim(), context }, { onSuccess: (r) => setSuggestion(r.draft) });
  }

  function accept() {
    setDraft(suggestion);
    setSuggestion("");
    ref.current?.focus();
  }

  if (!editing) {
    return (
      <p
        onDoubleClick={() => onEditingChange(true)}
        className={`mx-3 mb-2 cursor-text leading-snug text-foreground/90 ${readClassName}${text ? "" : " text-muted-foreground"}`}
        title="Double-click to edit"
      >
        {text || placeholder}
      </p>
    );
  }

  return (
    <div className="nodrag mx-2 mb-2 flex flex-col gap-1.5">
      <textarea
        ref={ref}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            setDraft(text);
            onEditingChange(false);
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            commit();
          }
        }}
        placeholder={placeholder}
        className="nodrag nowheel block h-[64px] w-full resize-none rounded border bg-background px-2 py-1.5 text-[11px] leading-snug outline-none focus:ring-1 focus:ring-ring"
      />

      {suggestion ? (
        <div className="nodrag rounded border border-primary/40 bg-primary/5 px-2 py-1.5">
          <div className="flex items-center gap-1">
            <Sparkles size={10} className="text-primary" />
            <span className="text-[9px] font-semibold uppercase tracking-wide text-primary">
              Suggested {label}
            </span>
            <button
              onMouseDown={keepFocus}
              onClick={() => setSuggestion("")}
              title="Discard the suggestion"
              className="ml-auto rounded p-0.5 text-muted-foreground/60 transition-colors hover:bg-accent hover:text-foreground"
            >
              <X size={10} />
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-foreground/90">{suggestion}</p>
          <button
            onMouseDown={keepFocus}
            onClick={accept}
            className="mt-1.5 inline-flex items-center gap-1 rounded border border-primary/40 bg-background px-2 py-0.5 text-[10px] font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <Check size={10} />
            Use and adjust
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            disabled={!seeded || isPending}
            onMouseDown={keepFocus}
            onClick={requestDraft}
            title={
              seeded
                ? `Draft this ${label} from your note. You review it before it is saved.`
                : "Jot a rough note first, then the model can phrase it"
            }
            className="nodrag inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[10px] font-medium transition-colors hover:bg-accent disabled:opacity-40"
          >
            {isPending ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
            Draft
          </button>
          {error && <span className="text-[9px] text-destructive">{error.message}</span>}
        </div>
      )}
    </div>
  );
}
