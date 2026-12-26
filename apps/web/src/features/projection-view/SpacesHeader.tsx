import { PanelLeftClose, X } from "lucide-react";
import { PANEL_TITLE_CLASS } from "@/lib/constants";
import { useLensStore } from "@/stores/lens-store";
import { LENS_COLORS } from "./draw-panel";
import { ProjectionSettings } from "./ProjectionSettings";

function ActiveLens() {
  const lens = useLensStore((s) => s.lens);
  const setLens = useLensStore((s) => s.setLens);
  if (!lens) return null;
  const stances = Object.values(lens.stanceByArgument);
  const supporting = stances.filter((s) => s === "support" || s === "mixed").length;
  const opposing = stances.filter((s) => s === "attack" || s === "mixed").length;
  return (
    <span className="flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-2 pr-1">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
      <span className="min-w-0 truncate text-[10px] font-medium text-foreground/80">
        {lens.label}
      </span>
      <span
        title="Arguments that support or oppose the claim"
        className="shrink-0 text-[9px] tabular-nums text-muted-foreground/70"
      >
        <span style={{ color: LENS_COLORS.support }}>{supporting} support</span>
        {" · "}
        <span style={{ color: LENS_COLORS.attack }}>{opposing} oppose</span>
      </span>
      <button
        type="button"
        onClick={() => setLens(null)}
        title="Show all arguments again"
        aria-label="Show all arguments again"
        className="shrink-0 rounded-full p-0.5 text-muted-foreground/60 transition-colors hover:bg-accent hover:text-foreground"
      >
        <X size={11} />
      </button>
    </span>
  );
}

export function SpacesHeader({ onCollapse }: { onCollapse: () => void }) {
  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-b bg-card px-3">
      <span className={PANEL_TITLE_CLASS}>Spaces</span>
      <ActiveLens />
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <ProjectionSettings />
        <button
          type="button"
          onClick={onCollapse}
          title="Collapse spaces panel"
          aria-label="Collapse spaces panel"
          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <PanelLeftClose size={13} />
        </button>
      </div>
    </div>
  );
}
