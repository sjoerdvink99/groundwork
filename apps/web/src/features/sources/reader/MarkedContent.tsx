import { useMemo } from "react";
import type { MarkedText } from "@/lib/types";
import { ComponentMark } from "./ComponentMark";
import { useVisibleComponents } from "./context";
import { runsOf, type Run } from "./marks";
import { trackText } from "./selection";

function RunText({ run }: { run: Run }) {
  const components = useVisibleComponents(run.componentIds);
  if (components.length === 0) return run.text;
  return <ComponentMark components={components}>{run.text}</ComponentMark>;
}

export function MarkedContent({ content }: { content: MarkedText }) {
  const runs = useMemo(() => runsOf(content), [content]);
  return (
    <span ref={(element) => (element ? trackText(element, content) : undefined)}>
      {runs.map((run) => (
        <RunText key={run.start} run={run} />
      ))}
    </span>
  );
}
