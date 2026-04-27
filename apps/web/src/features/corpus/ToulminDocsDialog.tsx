import { X } from "lucide-react";
import { TOULMIN_COLORS } from "@/lib/colors";

const TOULMIN_COMPONENTS: {
  key: keyof typeof TOULMIN_COLORS;
  label: string;
  definition: string;
  example: string;
}[] = [
  {
    key: "claim",
    label: "Claim",
    definition:
      "The central assertion or conclusion being argued for. The position the author wants the audience to accept.",
    example: '"Mandatory vaccination reduces population-level disease burden."',
  },
  {
    key: "grounds",
    label: "Grounds",
    definition:
      "The evidence, data, or facts presented to support the claim. The foundation upon which the argument rests.",
    example:
      '"Studies show a 90% reduction in measles incidence following mandatory vaccination programmes."',
  },
  {
    key: "warrant",
    label: "Warrant",
    definition:
      "The inferential bridge that connects the grounds to the claim. An often implicit principle that licenses the move from evidence to conclusion.",
    example:
      '"Interventions with strong empirical support in comparable populations generalise to new contexts."',
  },
  {
    key: "backing",
    label: "Backing",
    definition:
      "Further support for the warrant itself — explaining why the inferential principle should be trusted.",
    example:
      '"This generalisation principle is grounded in decades of epidemiological methodology and peer review."',
  },
  {
    key: "qualifier",
    label: "Qualifier",
    definition:
      "A modal term that expresses the degree of certainty or the conditions under which the claim holds.",
    example: '"Probably", "in most cases", "under standard conditions", "with high confidence."',
  },
  {
    key: "rebuttal",
    label: "Rebuttal",
    definition:
      "Exceptions, counter-arguments, or conditions that would undermine or limit the claim.",
    example:
      '"Unless herd immunity thresholds are already met, or contraindications apply to a significant sub-population."',
  },
];

interface Props {
  onClose: () => void;
}

export function ToulminDocsDialog({ onClose }: Props) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-base font-semibold">The Toulmin Model of Argumentation</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              A framework for analysing the structure and quality of arguments
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Developed by philosopher Stephen Toulmin in{" "}
            <span className="italic">The Uses of Argument</span> (1958), this model breaks an
            argument into six functional components. Groundwork extracts and analyses each component
            to reveal the inferential structure of scientific and policy documents.
          </p>

          <div className="space-y-3">
            {TOULMIN_COMPONENTS.map(({ key, label, definition, example }) => (
              <div key={key} className="rounded-lg border p-4">
                <div className="mb-2 flex items-center gap-2">
                  <span
                    className="rounded px-2 py-0.5 text-xs font-semibold text-white"
                    style={{ backgroundColor: TOULMIN_COLORS[key] }}
                  >
                    {label}
                  </span>
                </div>
                <p className="text-sm leading-relaxed">{definition}</p>
                <p className="mt-2 text-xs italic leading-relaxed text-muted-foreground">
                  {example}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-lg border bg-muted/30 p-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              How the components relate
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Grounds</span> support the{" "}
              <span className="font-medium text-foreground">Claim</span> via a{" "}
              <span className="font-medium text-foreground">Warrant</span>. The warrant's authority
              is justified by <span className="font-medium text-foreground">Backing</span>. A{" "}
              <span className="font-medium text-foreground">Qualifier</span> hedges the strength of
              the conclusion, while a <span className="font-medium text-foreground">Rebuttal</span>{" "}
              acknowledges conditions under which the claim would not hold.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
