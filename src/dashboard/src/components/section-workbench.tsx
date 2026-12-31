import { useDeferredValue, useState } from "react";
import { Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getOperationsForSection } from "@/lib/operations";
import type { ApiResponseSnapshot, DashboardState, SectionId } from "@/lib/types";
import { OperationCard } from "./operation-card";

type SectionWorkbenchProps = {
  sectionId: Exclude<SectionId, "overview" | "auth">;
  state: DashboardState;
  onStateChange: (
    updater: DashboardState | ((previous: DashboardState) => DashboardState),
  ) => void;
  onResponse: (snapshot: ApiResponseSnapshot) => void;
};

export function SectionWorkbench({
  sectionId,
  state,
  onStateChange,
  onResponse,
}: SectionWorkbenchProps) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const operations = getOperationsForSection(sectionId).filter((operation) => {
    const needle = deferredSearch.trim().toLowerCase();
    if (needle === "") {
      return true;
    }

    return (
      operation.label.toLowerCase().includes(needle) ||
      operation.description.toLowerCase().includes(needle) ||
      operation.method.toLowerCase().includes(needle)
    );
  });

  return (
    <div className="space-y-5">
      <Card className="border-white/10 bg-white/5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="text-base text-stone-100">Operation search</CardTitle>
          <CardDescription className="text-stone-400">
            Filter the live request cards for this domain.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-500" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter operations by label or method"
              className="border-white/10 bg-black/30 pl-10 text-stone-50"
            />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 2xl:grid-cols-2">
        {operations.map((operation) => (
          <OperationCard
            key={operation.id}
            operation={operation}
            state={state}
            onStateChange={onStateChange}
            onResponse={onResponse}
          />
        ))}
      </div>
    </div>
  );
}

