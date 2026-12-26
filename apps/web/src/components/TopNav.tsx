import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, GitBranch, Moon, Star, SunMedium } from "lucide-react";
import { Logo } from "@/components/Logo";
import { CorpusActionsMenu } from "@/features/corpus/CorpusActionsMenu";
import { ProjectSwitcher } from "@/features/corpus/ProjectSwitcher";
import { useCorpus } from "@/features/corpus/api";
import { SearchBar } from "@/features/search/SearchBar";
import { SourcesControl } from "@/features/sources/SourcesControl";
import {
  applyTheme,
  getPreferredTheme,
  getStoredTheme,
  setThemePreference,
  type ThemeMode,
} from "@/lib/theme";

const REPO_URL = "https://github.com/sjoerdvink99/groundwork";

function GitHubMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

interface Props {
  corpusId: string | null;
  onOpenDocs: () => void;
}

export function TopNav({ corpusId, onOpenDocs }: Props) {
  const { data: corpus } = useCorpus(corpusId ?? "");
  const storedTheme = getStoredTheme();
  const [theme, setTheme] = useState<ThemeMode>(getPreferredTheme());
  const [followSystem, setFollowSystem] = useState(storedTheme === null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!followSystem) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setTheme(media.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [followSystem]);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    setFollowSystem(false);
    setThemePreference(nextTheme);
  }

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-card px-3">
      <Link to="/" className="shrink-0" title="Home">
        <Logo size="sm" iconOnly />
      </Link>
      <div className="h-5 w-px bg-border" />

      <div className="flex min-w-0 shrink-0 items-center gap-3">
        <ProjectSwitcher corpusId={corpusId} corpusName={corpus?.name ?? null} />
        {corpus && (
          <SourcesControl
            key={corpus.id}
            corpusId={corpus.id}
            documentCount={corpus.document_count}
          />
        )}
        {corpus && (
          <div
            title="Extracted arguments"
            className="hidden items-center gap-3 text-[11px] text-muted-foreground sm:flex"
          >
            <span className="inline-flex items-center gap-1">
              <GitBranch size={11} className="shrink-0 text-muted-foreground/60" />
              <span className="tabular-nums">{corpus.argument_count}</span>
            </span>
          </div>
        )}
      </div>

      <div className="flex-1" />

      <div className="flex shrink-0 items-center gap-2">
        {corpusId && <SearchBar corpusId={corpusId} />}
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          title="Star Groundwork on GitHub"
          className="flex h-7 items-center gap-1.5 rounded-md border border-border px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <GitHubMark size={13} />
          <Star size={11} className="text-warrant" fill="currentColor" />
          Star
        </a>
        <button
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="flex h-8 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {theme === "dark" ? <SunMedium size={14} /> : <Moon size={14} />}
        </button>
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenDocs}
            title="Documentation"
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <BookOpen size={14} />
          </button>
          {corpusId && <CorpusActionsMenu corpusId={corpusId} />}
        </div>
      </div>
    </header>
  );
}
