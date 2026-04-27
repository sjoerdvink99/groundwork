import { useState } from "react";
import { Settings } from "lucide-react";
import { useCorpus, useUpdateCorpusContext } from "./api";
import { CorpusContextSheet } from "./CorpusContextSheet";
import type { CorpusContext } from "@/lib/types";

interface Props {
  corpusId: string;
}

export function CorpusActionsMenu({ corpusId }: Props) {
  const [open, setOpen] = useState(false);
  const { data: corpus } = useCorpus(corpusId);
  const updateContext = useUpdateCorpusContext(corpusId);

  const handleContextSave = async (context: CorpusContext | null) => {
    await updateContext.mutateAsync(context);
    setOpen(false);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Analysis context"
        className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <Settings size={14} />
      </button>

      {open && (
        <CorpusContextSheet
          initialContext={corpus?.context ?? null}
          onSave={handleContextSave}
          onClose={() => setOpen(false)}
          isPending={updateContext.isPending}
        />
      )}
    </>
  );
}
