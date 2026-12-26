import { useEffect, useRef, useState } from "react";
import { Settings2 } from "lucide-react";
import { Popover } from "@/components/Popover";
import { ProviderEditor } from "@/features/settings/ProviderEditor";
import { useLlmSession } from "@/features/settings/api";
import { useUIStore, type ZoomDensity } from "@/stores/ui-store";

const DENSITIES: { value: ZoomDensity; label: string; hint: string }[] = [
  {
    value: "detailed",
    label: "Detailed",
    hint: "Keep full cards longer and show shapes only when zoomed far out.",
  },
  { value: "standard", label: "Standard", hint: "Balanced text and shapes." },
  { value: "compact", label: "Compact", hint: "Simplify to shapes sooner as you zoom out." },
];

const SECTION_LABEL = "text-[10px] font-semibold uppercase tracking-wider text-muted-foreground";
const SEGMENT = "flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors";

function ZoomDensitySection() {
  const density = useUIStore((s) => s.zoomDensity);
  const setDensity = useUIStore((s) => s.setZoomDensity);
  const active = DENSITIES.find((d) => d.value === density) ?? DENSITIES[1];

  return (
    <div className="space-y-2 p-3">
      <p className={SECTION_LABEL}>Zoom detail</p>
      <div className="flex gap-1 rounded-md bg-muted p-0.5">
        {DENSITIES.map((option) => (
          <button
            key={option.value}
            onClick={() => setDensity(option.value)}
            className={`${SEGMENT} ${
              option.value === density
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="text-[10px] leading-snug text-muted-foreground">{active.hint}</p>
    </div>
  );
}

export function CanvasSettingsMenu({ buttonClass }: { buttonClass: string }) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { data: session, refetch } = useLlmSession();

  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  const status = session?.workbench;

  return (
    <>
      <button
        ref={anchorRef}
        onClick={() => setOpen((v) => !v)}
        title="Zoom detail and model"
        aria-label="Workbench settings"
        className={`relative ${buttonClass} ${open ? "bg-primary/15 text-primary" : ""}`}
      >
        <Settings2 size={12} />
        {status?.configured && (
          <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />
        )}
      </button>

      <Popover anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} width={300}>
        <ZoomDensitySection />

        <div className="border-t">
          <div className="flex items-baseline justify-between gap-2 px-3 pb-1 pt-3">
            <p className={SECTION_LABEL}>Workbench model</p>
            {status && (
              <span className="truncate font-mono text-[10px] text-muted-foreground/70">
                {status.model}
              </span>
            )}
          </div>
          {status && session && (
            <ProviderEditor
              slot="workbench"
              status={status}
              defaultOpenaiModel={session.openai_default_model}
            />
          )}
        </div>
      </Popover>
    </>
  );
}
