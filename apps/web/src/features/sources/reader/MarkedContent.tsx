import { useMemo } from "react";
import type { MarkedText } from "@/lib/types";
import { ComponentMark } from "./ComponentMark";
import { useVisibleComponents } from "./context";
import { runsOf, type Run } from "./marks";

function RunText({ run }: { run: Run }) {
  const components = useVisibleComponents(run.componentIds);
  if (components.length === 0) return run.text;
  return <ComponentMark components={components}>{run.text}</ComponentMark>;
}

export function MarkedContent({ content }: { content: MarkedText }) {
  const runs = useMemo(() => runsOf(content), [content]);
  return runs.map((run) => <RunText key={run.start} run={run} />);
}
