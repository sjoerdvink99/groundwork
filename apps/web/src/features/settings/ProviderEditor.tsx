import { useState } from "react";
import { Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { ExtractionCost } from "./ExtractionCost";
import {
  useConfigureSlot,
  useResetSlot,
  type LlmProvider,
  type LlmSessionStatus,
  type LlmSlot,
  type SlotRequest,
} from "./api";

const TAB = "flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors";
const FIELD =
  "h-7 w-full rounded-md border bg-background px-2 font-mono text-[11px] outline-none focus:ring-1 focus:ring-ring placeholder:font-sans placeholder:text-muted-foreground/60";
const LABEL = "block text-[10px] font-medium text-muted-foreground";

interface Props {
  slot: LlmSlot;
  session: LlmSessionStatus;
  estimateCorpusId?: string;
}

const PROVIDERS: { value: LlmProvider; label: string }[] = [
  { value: "claude", label: "Claude" },
  { value: "local", label: "Local" },
  { value: "openai", label: "OpenAI" },
];

export function ProviderEditor({ slot, session, estimateCorpusId }: Props) {
  const status = session[slot];
  const defaultOpenaiModel = session.openai_default_model;
  const offered = PROVIDERS.filter(({ value }) => value !== "claude" || session.claude_available);
  const [provider, setProvider] = useState<LlmProvider>(status.provider);
  const [baseUrl, setBaseUrl] = useState(
    status.provider === "local" ? status.base_url : "http://localhost:11434/v1",
  );
  const [localModel, setLocalModel] = useState(
    status.provider === "local" ? status.model : "llama3.1:8b",
  );
  const [openaiModel, setOpenaiModel] = useState(
    status.provider === "openai" ? status.model : defaultOpenaiModel,
  );
  const [claudeModel, setClaudeModel] = useState(
    status.provider === "claude" ? status.model : session.claude_default_model,
  );
  const [apiKey, setApiKey] = useState("");

  const configure = useConfigureSlot(slot);
  const reset = useResetSlot(slot);

  const requests: Record<LlmProvider, SlotRequest> = {
    claude: { provider: "claude", model: claudeModel.trim() },
    local: { provider: "local", base_url: baseUrl.trim(), model: localModel.trim() },
    openai: { provider: "openai", model: openaiModel.trim(), api_key: apiKey.trim() },
  };
  const complete: Record<LlmProvider, boolean> = {
    claude: true,
    local: Boolean(baseUrl.trim() && localModel.trim()),
    openai: Boolean(apiKey.trim() || status.key_hint),
  };
  const estimatedModels: Record<LlmProvider, string> = {
    claude: claudeModel,
    local: localModel,
    openai: openaiModel.trim() || defaultOpenaiModel,
  };
  const canSubmit = complete[provider];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || configure.isPending) return;
    try {
      await configure.mutateAsync(requests[provider]);
      setApiKey("");
    } catch {}
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-2.5 p-3">
        <div className="flex gap-1 rounded-md bg-muted p-0.5">
          {offered.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setProvider(value)}
              className={`${TAB} ${
                provider === value
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {provider === "claude" && (
          <div className="space-y-1">
            <label htmlFor={`${slot}-claude-model`} className={LABEL}>
              Model
            </label>
            <input
              id={`${slot}-claude-model`}
              value={claudeModel}
              onChange={(e) => setClaudeModel(e.target.value)}
              placeholder={session.claude_default_model}
              autoComplete="off"
              spellCheck={false}
              className={FIELD}
            />
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Uses the Claude Code login on this computer. Calls count toward your plan limits.
            </p>
          </div>
        )}

        {provider === "local" && (
          <div className="space-y-2">
            <div className="space-y-1">
              <label htmlFor={`${slot}-endpoint`} className={LABEL}>
                Endpoint
              </label>
              <input
                id={`${slot}-endpoint`}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="http://localhost:11434/v1"
                autoComplete="off"
                spellCheck={false}
                className={FIELD}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${slot}-model`} className={LABEL}>
                Model
              </label>
              <input
                id={`${slot}-model`}
                value={localModel}
                onChange={(e) => setLocalModel(e.target.value)}
                placeholder="llama3.1:8b"
                autoComplete="off"
                spellCheck={false}
                className={FIELD}
              />
            </div>
          </div>
        )}

        {provider === "openai" && (
          <div className="space-y-2">
            <div className="space-y-1">
              <label htmlFor={`${slot}-key`} className={LABEL}>
                API key
              </label>
              <input
                id={`${slot}-key`}
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  status.key_hint ? `Keeping ${status.key_hint}. Type to replace it.` : "sk-…"
                }
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className={FIELD}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${slot}-openai-model`} className={LABEL}>
                Model
              </label>
              <input
                id={`${slot}-openai-model`}
                value={openaiModel}
                onChange={(e) => setOpenaiModel(e.target.value)}
                placeholder={defaultOpenaiModel}
                autoComplete="off"
                spellCheck={false}
                className={FIELD}
              />
            </div>
          </div>
        )}

        {configure.error && (
          <p className="text-[10px] leading-relaxed text-destructive">{configure.error.message}</p>
        )}

        <div className="flex gap-1.5">
          <button
            type="submit"
            disabled={!canSubmit || configure.isPending}
            className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md bg-primary text-[11px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {configure.isPending && <Loader2 size={11} className="animate-spin" />}
            {configure.isPending ? "Verifying…" : "Use this model"}
          </button>
          {status.configured && (
            <button
              type="button"
              onClick={() => reset.mutate()}
              disabled={reset.isPending}
              title="Fall back to the server's configured model"
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>

        {provider === "openai" && (
          <p className="flex gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
            <ShieldCheck size={10} className="mt-0.5 shrink-0" />
            <span>
              Kept in server memory only. It is never written to disk, and the browser cannot read
              it. Forgotten when you reset it, close the tab, go idle, or the API restarts.
            </span>
          </p>
        )}
      </form>

      {estimateCorpusId && (
        <ExtractionCost
          corpusId={estimateCorpusId}
          provider={provider}
          model={estimatedModels[provider]}
        />
      )}
    </>
  );
}
