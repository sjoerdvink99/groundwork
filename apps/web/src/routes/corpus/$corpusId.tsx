import { createFileRoute, useParams } from "@tanstack/react-router";
import { Workbench } from "@/components/Workbench";

export const Route = createFileRoute("/corpus/$corpusId")({
  component: CorpusRoute,
});

function CorpusRoute() {
  const { corpusId } = useParams({ from: "/corpus/$corpusId" });
  return <Workbench corpusId={corpusId} />;
}
