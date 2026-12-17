import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Popover } from "@/components/Popover";
import { KindMark } from "@/components/KindMark";
import type { SearchResult } from "@/lib/types";
import { useSelectionStore } from "@/stores/selection-store";
import { useArgumentDetailStore } from "@/stores/argument-detail-store";
import { useCorpusSearch } from "./api";

const KIND_LABEL: Record<SearchResult["kind"], string> = {
  claim: "Claim",
  grounds: "Grounds",
  warrant: "Warrant",
  backing: "Backing",
  qualifier: "Qualifier",
  rebuttal: "Rebuttal",
};

function highlight(text: string, query: string) {
  if (!query) return text;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) return text;
  return (
    <>
      {text.slice(0, index)}
      <strong className="font-semibold text-foreground">
        {text.slice(index, index + query.length)}
      </strong>
      {text.slice(index + query.length)}
    </>
  );
}

interface Props {
  corpusId: string;
}

export function SearchBar({ corpusId }: Props) {
  const [raw, setRaw] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectArguments = useSelectionStore((s) => s.selectArguments);
  const openDetail = useArgumentDetailStore((s) => s.open);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(raw), 250);
    return () => clearTimeout(timer);
  }, [raw]);

  const { data, isFetching, isError } = useCorpusSearch(corpusId, query);
  const results = data?.results ?? [];

  useEffect(() => {
    setActiveIndex(0);
  }, [results.length, query]);

  function close() {
    setOpen(false);
  }

  function select(result: SearchResult) {
    openDetail(result.argument_id, result.kind);
    selectArguments([result.argument_id]);
    setRaw("");
    setQuery("");
    close();
    inputRef.current?.blur();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      close();
      inputRef.current?.blur();
      return;
    }
    if (!open || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      select(results[activeIndex]);
    }
  }

  const showDropdown = open && query.trim().length >= 2;

  return (
    <div ref={anchorRef} className="relative w-full max-w-sm">
      <Search
        size={13}
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
      />
      <input
        ref={inputRef}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search this corpus…"
        className="h-8 w-full rounded-md border border-transparent bg-muted/50 pl-8 pr-8 text-[12px] outline-none transition-colors placeholder:text-muted-foreground/60 hover:bg-muted focus:border-border focus:bg-background"
      />
      {isFetching && (
        <Loader2
          size={12}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
        />
      )}

      <Popover anchorRef={anchorRef} open={showDropdown} onClose={close} width="anchor">
        {isFetching && results.length === 0 ? (
          <p className="px-3 py-4 text-center text-[11px] text-muted-foreground/70">Searching…</p>
        ) : results.length === 0 ? (
          <p className="px-3 py-4 text-center text-[11px] text-muted-foreground/70">
            {isError ? "Search is unavailable" : "No matches in this corpus"}
          </p>
        ) : (
          <div className="gw-scroll max-h-[360px] overflow-y-auto py-1">
            {results.map((r, i) => (
              <button
                key={r.id}
                onMouseEnter={() => setActiveIndex(i)}
                onClick={() => select(r)}
                className={`flex w-full items-start gap-2 px-3 py-2 text-left transition-colors ${
                  i === activeIndex ? "bg-accent" : ""
                }`}
              >
                <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded bg-muted px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-foreground/70">
                  <KindMark type={r.kind} size={9} />
                  {KIND_LABEL[r.kind]}
                </span>
                <span className="line-clamp-2 min-w-0 flex-1 text-[12px] leading-snug text-foreground/90">
                  {highlight(r.text, query.trim())}
                </span>
              </button>
            ))}
          </div>
        )}
      </Popover>
    </div>
  );
}
