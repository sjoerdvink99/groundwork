import { useState } from "react";
import { X, Briefcase, FlaskConical, Landmark, ChevronDown, ChevronUp } from "lucide-react";
import type { CorpusContext, UseCase } from "@/lib/types";

const USE_CASES: {
  value: UseCase;
  label: string;
  description: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  {
    value: "intelligence",
    label: "Intelligence",
    description: "Government, security & threat assessment",
    Icon: Briefcase,
  },
  {
    value: "science",
    label: "Science",
    description: "Systematic review & empirical research",
    Icon: FlaskConical,
  },
  {
    value: "policy",
    label: "Policy",
    description: "Regulatory, legal & normative documents",
    Icon: Landmark,
  },
];

const CUSTOM_INSTRUCTIONS_MAX = 1500;

interface CorpusContextSheetProps {
  initialContext: CorpusContext | null;
  onSave: (context: CorpusContext | null) => void;
  onClose: () => void;
  isPending?: boolean;
}

export function CorpusContextSheet({
  initialContext,
  onSave,
  onClose,
  isPending = false,
}: CorpusContextSheetProps) {
  const [useCase, setUseCase] = useState<UseCase | null>(initialContext?.use_case ?? null);
  const [role, setRole] = useState(initialContext?.role ?? "");
  const [domain, setDomain] = useState(initialContext?.domain ?? "");
  const [customInstructions, setCustomInstructions] = useState(
    initialContext?.custom_instructions ?? "",
  );
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(initialContext?.custom_instructions));

  const hasAnyValue =
    useCase ||
    role.trim() ||
    domain.trim() ||
    customInstructions.trim() ||
    initialContext?.extraction_focus;

  const handleSave = () => {
    if (!hasAnyValue) {
      onSave(null);
      return;
    }
    onSave({
      use_case: useCase,
      role: role.trim() || null,
      domain: domain.trim() || null,
      custom_instructions: customInstructions.trim() || null,
      extraction_focus: initialContext?.extraction_focus ?? null,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-black/30"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l bg-card shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-sm font-semibold">Analysis Context</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Guides LLM extraction toward your domain and intent
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div className="space-y-2">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Use case
            </label>
            <div className="grid grid-cols-3 gap-2">
              {USE_CASES.map(({ value, label, description, Icon }) => {
                const selected = useCase === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setUseCase(selected ? null : value)}
                    className={`flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-all ${
                      selected
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "hover:border-border/80 hover:bg-accent/50"
                    }`}
                  >
                    <Icon
                      size={14}
                      className={selected ? "text-primary" : "text-muted-foreground"}
                    />
                    <span className="text-xs font-medium">{label}</span>
                    <span className="text-[10px] leading-tight text-muted-foreground">
                      {description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Your role
            </label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g. systematic reviewer, OSINT analyst, policy researcher"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Domain
            </label>
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="e.g. climate policy, oncology, counter-terrorism"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              className="flex w-full items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
            >
              <span>Advanced</span>
              {advancedOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            {advancedOpen && (
              <div className="space-y-1.5">
                <textarea
                  value={customInstructions}
                  onChange={(e) =>
                    setCustomInstructions(e.target.value.slice(0, CUSTOM_INSTRUCTIONS_MAX))
                  }
                  rows={5}
                  placeholder="Additional instructions for argument extraction — e.g. how to handle hedge phrases, which component types to prioritise, domain-specific terminology."
                  className="w-full resize-none rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <p className="text-right text-[10px] text-muted-foreground">
                  {customInstructions.length} / {CUSTOM_INSTRUCTIONS_MAX}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-dashed bg-muted/20 px-4 py-3">
            <p className="text-xs leading-relaxed text-muted-foreground">
              Context is injected into the extraction prompt for every document in this corpus. It
              helps the model infer domain-appropriate warrants and classify argument components
              correctly for your field.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t px-6 py-4">
          {hasAnyValue && (
            <button
              type="button"
              onClick={() => {
                setUseCase(null);
                setRole("");
                setDomain("");
                setCustomInstructions("");
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Clear context
            </button>
          )}
          <div className={`flex gap-2 ${!hasAnyValue ? "ml-auto" : ""}`}>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
