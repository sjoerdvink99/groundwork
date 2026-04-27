import { createFileRoute, useParams } from "@tanstack/react-router";
import { Workbench } from "@/components/Workbench";
import { useDevSeedThemes } from "@/features/workspace/dev-seed-themes";

export const Route = createFileRoute("/corpus/$corpusId")({
  component: CorpusRoute,
});

function CorpusRoute() {
  const { corpusId } = useParams({ from: "/corpus/$corpusId" });
  useDevSeedThemes(corpusId);
  return <Workbench corpusId={corpusId} />;
}
