import { createFileRoute } from "@tanstack/react-router";
import { Workbench } from "@/components/Workbench";

export const Route = createFileRoute("/")({
  component: () => <Workbench corpusId={null} />,
});
