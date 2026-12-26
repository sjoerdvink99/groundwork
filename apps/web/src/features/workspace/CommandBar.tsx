import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { ArrowUp, Loader2, Sparkles, X } from "lucide-react";
import { isTyping } from "@/lib/keyboard";
import type { CommandResult } from "@/lib/types";
import { useArgumentGraph } from "@/features/argument-graph/api";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { addComponents } from "./add";
import { nextClaimPosition } from "./chain";
import { runCommand } from "./command-api";
import { gatherOutcome, selectGatherComponents } from "./command";
import { authoredClaims } from "./requests";

interface Exchange {
  reply: string;
  outcome: string | null;
}

export const COMMAND_INPUT_ID = "command-input";

const LINE_HEIGHT = 18;
const MAX_LINES = 6;

export function CommandBar({ corpusId }: { corpusId: string }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const addAuthored = useWorkspaceStore((s) => s.addAuthored);
  const { data: graph } = useArgumentGraph(corpusId);
  const { fitView } = useReactFlow();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      e.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const resize = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    const content = el.scrollHeight;
    el.style.height = `${Math.min(content, LINE_HEIGHT * MAX_LINES)}px`;
    setWrapped(content > LINE_HEIGHT * 1.5);
  }, []);

  useLayoutEffect(resize, [resize, value, focused]);

  const focusNodes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      window.setTimeout(() => {
        fitView({
          nodes: ids.map((id) => ({ id })),
          padding: ids.length === 1 ? 2.5 : 0.5,
          duration: 450,
        });
      }, 80);
    },
    [fitView],
  );

  const execute = useCallback(
    (result: CommandResult): Exchange => {
      if (result.intent === "gather") {
        const workspaceNodes = useWorkspaceStore.getState().workspaces[corpusId]?.nodes ?? [];
        const present = new Set(workspaceNodes.map((n) => n.componentId));
        const components = selectGatherComponents(
          graph?.nodes ?? [],
          result.component_ids,
          result.count,
          present,
        );
        if (components.length === 0) {
          return {
            reply:
              "Nothing new matched. The corpus may not cover it, or it is already on the canvas.",
            outcome: null,
          };
        }
        addComponents(corpusId, components);
        const added = new Set(components.map((c) => c.componentId));
        const nodeIds = (useWorkspaceStore.getState().workspaces[corpusId]?.nodes ?? [])
          .filter((n) => added.has(n.componentId))
          .map((n) => n.id);
        focusNodes(nodeIds);
        return { reply: result.reply, outcome: gatherOutcome(components.length, result.kinds) };
      }
      if (result.intent === "frame") {
        const ids = result.claims.map((text) => {
          const nodes = useWorkspaceStore.getState().workspaces[corpusId]?.nodes ?? [];
          return addAuthored(corpusId, "claim", text, nextClaimPosition(authoredClaims(nodes)));
        });
        focusNodes(ids);
        return {
          reply: result.reply,
          outcome: `${ids.length} claim${ids.length === 1 ? "" : "s"}`,
        };
      }
      if (result.intent === "ask") {
        useWorkspaceStore.getState().requestOperation(corpusId, {
          operationType: "inquire",
          label: "Ask",
          hint: result.question,
          argumentIds: [],
        });
        return { reply: result.reply, outcome: "Answering" };
      }
      return { reply: result.reply, outcome: null };
    },
    [corpusId, graph, addAuthored, focusNodes],
  );

  async function submit() {
    const utterance = value.trim();
    if (!utterance || busy) return;
    setBusy(true);
    setExchange(null);
    try {
      const result = await runCommand(corpusId, utterance);
      setExchange(execute(result));
      setValue("");
    } catch (failure) {
      const reply = failure instanceof Error ? failure.message : "The request failed.";
      setExchange({ reply, outcome: null });
    } finally {
      setBusy(false);
    }
  }

  const ready = value.trim().length > 0 && !busy;

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-1.5">
      <div
        onTransitionEnd={resize}
        className={`flex gap-2 border bg-card/95 py-1.5 pl-3 pr-1.5 shadow-sm backdrop-blur transition-all duration-300 ${
          wrapped ? "items-end rounded-2xl" : "items-center rounded-full"
        } ${focused ? "border-primary/40 shadow-md ring-2 ring-primary/10" : "border-border"}`}
      >
        <Sparkles
          size={13}
          className={`shrink-0 transition-colors ${wrapped ? "mb-1" : ""} ${
            focused || busy ? "text-primary" : "text-muted-foreground/70"
          }`}
        />
        <textarea
          ref={inputRef}
          id={COMMAND_INPUT_ID}
          aria-label="Command"
          value={value}
          disabled={busy}
          rows={1}
          onChange={(e) => setValue(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
            if (e.key === "Escape") inputRef.current?.blur();
          }}
          placeholder="Gather evidence, frame claims, or ask a question…"
          className={`nowheel gw-scroll-tight block resize-none overflow-y-auto bg-transparent py-0 text-xs leading-[18px] outline-none transition-[width] duration-300 placeholder:text-muted-foreground/60 disabled:opacity-60 ${
            focused || value ? "w-96" : "w-80"
          }`}
        />
        <div className="flex h-[22px] w-[22px] shrink-0 items-center justify-center">
          {busy ? (
            <Loader2 size={13} className="animate-spin text-primary" />
          ) : !focused && !value ? (
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
              /
            </kbd>
          ) : (
            <button
              type="button"
              aria-label="Run command"
              disabled={!ready}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void submit()}
              className={`flex h-[22px] w-[22px] items-center justify-center rounded-full transition-colors ${
                ready
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-muted text-muted-foreground/50"
              }`}
            >
              <ArrowUp size={12} strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>

      {exchange && (
        <div className="gw-fade-up flex max-w-[34rem] items-start gap-2 rounded-xl border border-border bg-card/95 px-2.5 py-1.5 shadow-sm backdrop-blur">
          {exchange.outcome && (
            <span className="mt-px shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
              {exchange.outcome}
            </span>
          )}
          <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-muted-foreground">
            {exchange.reply}
          </span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setExchange(null)}
            className="mt-px shrink-0 rounded p-0.5 text-muted-foreground/60 transition-colors hover:bg-accent hover:text-foreground"
          >
            <X size={11} />
          </button>
        </div>
      )}
    </div>
  );
}
