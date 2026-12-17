import { useEffect, useRef, useState } from "react";
import { Cpu } from "lucide-react";
import { Popover } from "@/components/Popover";
import { ProviderEditor } from "./ProviderEditor";
import { useLlmSession, type LlmSlot } from "./api";

const TITLES: Record<LlmSlot, string> = {
  extraction: "Extraction model",
  workbench: "Workbench model",
};

interface Props {
  slot: LlmSlot;
  buttonClass: string;
  align?: "left" | "right";
  estimateCorpusId?: string;
}

export function ModelControl({ slot, buttonClass, align = "left", estimateCorpusId }: Props) {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const { data: session, refetch } = useLlmSession();

  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  const status = session?.[slot];
  const title = TITLES[slot];
  const label = status ? `${title} — ${status.model}` : title;

  return (
    <>
      <button
        ref={anchorRef}
        onClick={() => setOpen((v) => !v)}
        title={label}
        aria-label={label}
        className={`relative ${buttonClass}`}
      >
        <Cpu size={12} />
        {status?.configured && (
          <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary" />
        )}
      </button>

      <Popover
        anchorRef={anchorRef}
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        width={300}
      >
        <div className="border-b px-3 py-2">
          <p className="text-[12px] font-semibold">{title}</p>
        </div>

        {status && session && (
          <ProviderEditor
            key={`${status.provider}|${status.base_url}|${status.model}|${status.configured}`}
            slot={slot}
            status={status}
            defaultOpenaiModel={session.openai_default_model}
            estimateCorpusId={estimateCorpusId}
          />
        )}
      </Popover>
    </>
  );
}
