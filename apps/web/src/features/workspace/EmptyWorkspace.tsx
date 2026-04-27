import { Workflow } from "lucide-react";

export function EmptyWorkspace() {
  return (
    <div className="gw-canvas flex h-full w-full flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted/60 ring-1 ring-border">
        <Workflow size={22} className="text-muted-foreground/70" />
      </div>
      <div className="max-w-[18rem] space-y-1.5">
        <p className="text-sm font-medium">Your workspace</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Select or create a project from the dropdown above to start building claims, evidence, and
          arguments.
        </p>
      </div>
    </div>
  );
}
