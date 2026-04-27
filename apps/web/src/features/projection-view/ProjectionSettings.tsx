import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Info, Settings2, Sparkles, Spline, Waypoints } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import { TOULMIN_COMPONENT_ORDER } from "@/lib/constants";
import { useUIStore, type SelectionScope } from "@/stores/ui-store";

const SCOPE_OPTIONS: { value: SelectionScope; label: string; hint: string }[] = [
  { value: "argument", label: "Argument", hint: "Highlight the whole argument" },
  { value: "one-hop", label: "+1 hop", hint: "Add directly connected neighbors" },
  { value: "node", label: "Node", hint: "Highlight only the clicked node" },
];

interface ToggleRowProps {
  icon: ReactNode;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  indented?: boolean;
  onToggle: () => void;
}

function ToggleRow({
  icon,
  label,
  hint,
  checked,
  disabled = false,
  indented = false,
  onToggle,
}: ToggleRowProps) {
  return (
    <button
      onClick={onToggle}
      disabled={disabled}
      title={hint}
      className={`flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors ${
        indented ? "pl-7" : ""
      } ${disabled ? "cursor-default opacity-40" : "hover:bg-accent"}`}
    >
      <span className="shrink-0 text-muted-foreground">{icon}</span>
      <span className="flex-1 text-[12px] text-foreground">{label}</span>
      <span
        className={`flex h-4 w-7 items-center rounded-full px-0.5 transition-colors ${
          checked ? "bg-primary" : "bg-muted-foreground/30"
        }`}
      >
        <span
          className={`h-3 w-3 rounded-full bg-card transition-transform ${
            checked ? "translate-x-3" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

export function ProjectionSettings() {
  const selectionScope = useUIStore((s) => s.selectionScope);
  const showEdges = useUIStore((s) => s.showEdges);
  const showCorpusRelations = useUIStore((s) => s.showCorpusRelations);
  const showNodeTooltip = useUIStore((s) => s.showNodeTooltip);
  const showThemeGist = useUIStore((s) => s.showThemeGist);
  const visibleComponents = useUIStore((s) => s.visibleComponents);
  const setSelectionScope = useUIStore((s) => s.setSelectionScope);
  const setShowEdges = useUIStore((s) => s.setShowEdges);
  const setShowCorpusRelations = useUIStore((s) => s.setShowCorpusRelations);
  const setShowNodeTooltip = useUIStore((s) => s.setShowNodeTooltip);
  const setShowThemeGist = useUIStore((s) => s.setShowThemeGist);
  const toggleComponent = useUIStore((s) => s.toggleComponent);

  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointer(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Visualization settings"
        className={`flex h-7 w-7 items-center justify-center rounded-md border bg-card/80 backdrop-blur transition-colors hover:bg-accent ${
          open ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        <Settings2 size={14} />
      </button>

      {open && (
        <div className="absolute right-0 top-9 w-60 overflow-hidden rounded-lg border bg-popover shadow-xl">
          <div className="border-b px-3 py-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Selection scope
            </p>
            <div className="flex gap-1 rounded-md bg-muted p-0.5">
              {SCOPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  title={opt.hint}
                  onClick={() => setSelectionScope(opt.value)}
                  className={`flex-1 rounded px-1.5 py-1 text-[11px] font-medium transition-colors ${
                    selectionScope === opt.value
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-b">
            <ToggleRow
              icon={<Spline size={13} />}
              label="Show edges"
              hint="Draw relations between the highlighted nodes"
              checked={showEdges}
              onToggle={() => setShowEdges(!showEdges)}
            />
            <ToggleRow
              icon={<Waypoints size={13} />}
              label="Claim relations"
              hint="Relations between claims in different arguments — corroborates, replicates, refines, contends"
              checked={showEdges && showCorpusRelations}
              disabled={!showEdges}
              indented
              onToggle={() => setShowCorpusRelations(!showCorpusRelations)}
            />
          </div>

          <div className="border-b">
            <ToggleRow
              icon={<Info size={13} />}
              label="Node tooltip"
              hint="Show a component's text, kind, and source when hovering it"
              checked={showNodeTooltip}
              onToggle={() => setShowNodeTooltip(!showNodeTooltip)}
            />
            <ToggleRow
              icon={<Sparkles size={13} />}
              label="Theme summary"
              hint="Dwell on a theme outline to have its nodes summarized in one line"
              checked={showThemeGist}
              onToggle={() => setShowThemeGist(!showThemeGist)}
            />
          </div>

          <div className="px-3 py-2.5">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Components
            </p>
            <div className="space-y-0.5">
              {TOULMIN_COMPONENT_ORDER.map((type) => {
                const visible = visibleComponents[type];
                return (
                  <button
                    key={type}
                    onClick={() => toggleComponent(type)}
                    className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-accent"
                  >
                    <span style={{ opacity: visible ? 1 : 0.25 }}>
                      <KindMark type={type} size={13} />
                    </span>
                    <span
                      className={`flex-1 text-[12px] capitalize ${
                        visible ? "text-foreground" : "text-muted-foreground/60"
                      }`}
                    >
                      {type}
                    </span>
                    {visible && <Check size={12} className="shrink-0 text-muted-foreground" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
