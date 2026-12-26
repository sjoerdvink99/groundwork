import { MessageCircleQuestion, Undo2 } from "lucide-react";
import { KindMark } from "@/components/KindMark";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { COMMAND_INPUT_ID } from "./CommandBar";
import { useAddAuthored } from "./useAddAuthored";

const ACTION =
  "pointer-events-auto flex w-full items-center gap-3 rounded-lg border bg-card px-3 py-2.5 text-left shadow-sm transition-colors hover:bg-accent";

function Action({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={ACTION}>
      <span className="flex w-5 shrink-0 justify-center">{icon}</span>
      <span>
        <span className="block text-xs font-medium">{title}</span>
        <span className="block text-[11px] text-muted-foreground">{detail}</span>
      </span>
    </button>
  );
}

export function EmptyCanvas({ corpusId }: { corpusId: string }) {
  const add = useAddAuthored(corpusId);
  const undo = useWorkspaceStore((s) => s.undo);
  const canUndo = useWorkspaceStore((s) => Boolean(s.histories[corpusId]?.past.length));

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
      <div className="w-full max-w-[19rem] space-y-2">
        <p className="pb-1 text-center text-sm font-medium">Start your argument</p>
        <Action
          icon={<KindMark type="claim" size={16} />}
          title="Write a claim"
          detail="Then find the evidence for and against it"
          onClick={() => add("claim")}
        />
        <Action
          icon={<KindMark type="grounds" size={16} />}
          title="Record new evidence"
          detail="Then trace which claims it affects"
          onClick={() => add("grounds")}
        />
        <Action
          icon={<MessageCircleQuestion size={16} className="text-muted-foreground" />}
          title="Ask the corpus"
          detail="Type a question or a request in the bar above"
          onClick={() => document.getElementById(COMMAND_INPUT_ID)?.focus()}
        />
        <p className="pt-1 text-center text-[11px] leading-relaxed text-muted-foreground">
          You can also drag a box around nodes in the spaces and add them here.
        </p>
        {canUndo && (
          <button
            type="button"
            onClick={() => undo(corpusId)}
            className="pointer-events-auto mx-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/10"
          >
            <Undo2 size={12} />
            Undo
          </button>
        )}
      </div>
    </div>
  );
}
