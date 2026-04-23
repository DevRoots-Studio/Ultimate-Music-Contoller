import { useDeferredValue, useState } from "react";
import { ListTree, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { SectionDefinition } from "@/lib/dashboard";

type RouteInventoryProps = {
  section: SectionDefinition;
};

export function RouteInventory({ section }: RouteInventoryProps) {
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const filteredRoutes = section.routePreview.filter((route) =>
    route.toLowerCase().includes(deferredSearch.trim().toLowerCase()),
  );

  return (
    <Card className="border-white/10 bg-white/5 shadow-[0_30px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl">
      <CardHeader className="border-b border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base text-stone-100">
              {section.label} route inventory
            </CardTitle>
            <CardDescription className="text-stone-400">
              Every endpoint currently wired into the backend for this domain.
            </CardDescription>
          </div>
          <Badge className="border-white/10 bg-white/10 text-stone-200">
            {section.routeCount} endpoints
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 p-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-500" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter the route inventory"
            className="border-white/10 bg-black/30 pl-10 text-stone-50"
          />
        </div>
        <ScrollArea className="h-[28rem] rounded-3xl border border-white/10 bg-black/30">
          <div className="space-y-3 p-4">
            {filteredRoutes.map((route) => (
              <div
                key={route}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
              >
                <div className="mb-2 flex items-center gap-2 text-sm font-medium text-stone-100">
                  <ListTree className="size-4 text-amber-300" />
                  {route}
                </div>
                <div className="text-xs leading-5 text-stone-400">
                  This route is part of the selected control surface and will be wired to
                  a live request card in the next slice.
                </div>
              </div>
            ))}
            {filteredRoutes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-sm text-stone-400">
                No routes matched that filter.
              </div>
            ) : null}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

