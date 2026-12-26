import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronsUpDown, FileText, FolderPlus, Search } from "lucide-react";
import { Popover } from "@/components/Popover";
import { useUIStore } from "@/stores/ui-store";
import type { Corpus } from "@/lib/types";
import { useCorpora } from "./api";
import { CreateCorpusDialog } from "./CreateCorpusDialog";

interface Props {
  corpusId: string | null;
  corpusName: string | null;
}

export function ProjectSwitcher({ corpusId, corpusName }: Props) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const { data: corpora } = useCorpora();
  const navigate = useNavigate();
  const setSourcesOpen = useUIStore((s) => s.setSourcesOpen);

  const filtered = (corpora ?? []).filter((c) =>
    c.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  function close() {
    setOpen(false);
    setFilter("");
  }

  function handleCreated(corpus: Corpus) {
    setCreating(false);
    close();
    setSourcesOpen(true);
    navigate({ to: "/corpus/$corpusId", params: { corpusId: corpus.id } });
  }

  return (
    <>
      <button
        ref={anchorRef}
        onClick={() => setOpen((v) => !v)}
        className="flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-semibold transition-colors hover:bg-accent"
      >
        <span className={`truncate ${corpusName ? "" : "text-muted-foreground"}`}>
          {corpusName ?? "Select a project"}
        </span>
        <ChevronsUpDown size={12} className="shrink-0 text-muted-foreground" />
      </button>

      <Popover anchorRef={anchorRef} open={open} onClose={close} width={360}>
        <div className="border-b p-2">
          <div className="flex items-center gap-1.5 rounded-md border bg-background px-2 py-1.5 focus-within:ring-1 focus-within:ring-ring">
            <Search size={12} className="shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Find a project…"
              className="w-full bg-transparent text-[12px] outline-none placeholder:text-muted-foreground/60"
            />
          </div>
        </div>
        <div className="gw-scroll max-h-[320px] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <p className="px-3 py-4 text-center text-[11px] text-muted-foreground/70">
              No projects found
            </p>
          ) : (
            filtered.map((c) => (
              <Link
                key={c.id}
                to="/corpus/$corpusId"
                params={{ corpusId: c.id }}
                onClick={close}
                className={`flex items-center gap-2 px-3 py-2 text-[12px] transition-colors hover:bg-accent ${
                  c.id === corpusId ? "bg-accent/50" : ""
                }`}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/60">
                  {c.document_count} docs
                </span>
                {c.id === corpusId && <Check size={12} className="shrink-0 text-primary" />}
              </Link>
            ))
          )}
        </div>
        <div className="border-t p-1">
          {corpusId && (
            <button
              onClick={() => {
                close();
                setSourcesOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[12px] font-medium transition-colors hover:bg-accent"
            >
              <FileText size={13} className="shrink-0 text-muted-foreground" />
              Sources of this project
            </button>
          )}
          <button
            onClick={() => {
              close();
              setCreating(true);
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[12px] font-medium text-primary transition-colors hover:bg-accent"
          >
            <FolderPlus size={13} className="shrink-0" />
            New project
          </button>
        </div>
      </Popover>

      {creating && (
        <CreateCorpusDialog onClose={() => setCreating(false)} onCreated={handleCreated} />
      )}
    </>
  );
}
