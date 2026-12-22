import { CircleArrowUp } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";

/** Shown when the connected Core predates the Forms API and answers 404 on its routes. */
export function FormsUnsupported() {
  return (
    <EmptyState
      icon={CircleArrowUp}
      title="Update OvertCMS Core to use Forms"
      description="This server runs a version of OvertCMS Core without the Forms API. Update it to v0.4.0 or later, then reload this page. Nothing else in the Admin is affected."
    />
  );
}
