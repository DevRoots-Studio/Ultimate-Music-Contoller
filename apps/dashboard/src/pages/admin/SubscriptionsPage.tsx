import type { Changed } from "@umc/api/contract";
import { ChevronLeft, ChevronRight, Plus, SearchX } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../../lib/api";
import { useAct, useAll } from "../../lib/data";
import { Button, Empty, Loaded, PageHead, Panel } from "../../ui/basics";
import { read, SelectField, TextField } from "../../ui/forms";
import { FormDialog } from "../../ui/overlays";
import { SubscriptionList } from "../HomePage";
import { DISCORD_ID } from "../subscription/PeoplePanel";

export function SubscriptionsPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const status = params.get("status") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const wanted = useDeferredValue(search.trim());

  const change = (next: Record<string, string>) =>
    setParams(
      (before) => {
        for (const [name, value] of Object.entries({ page: "", ...next })) {
          if (value) before.set(name, value);
          else before.delete(name);
        }
        return before;
      },
      { replace: true },
    );
  // The address keeps the search, so going back to the list shows the same one.
  useEffect(() => {
    if (wanted === (params.get("search") ?? "")) return;
    const timer = setTimeout(() => change({ search: wanted }), 250);
    return () => clearTimeout(timer);
  });

  const query = useAll(
    new URLSearchParams({
      ...(params.get("search") ? { search: params.get("search")! } : {}),
      ...(status ? { status } : {}),
      // People count pages from one, the API from zero.
      page: String(page - 1),
    }).toString(),
  );
  return (
    <>
      <PageHead title="Subscriptions" actions={<NewSubscription />} />
      <div className="mb-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <TextField
          label="Search"
          type="search"
          maxLength={60}
          placeholder="Owner, server or subscription ID"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <SelectField
          label="State"
          value={status}
          onChange={(event) => change({ status: event.target.value })}
        >
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="frozen">Frozen</option>
          <option value="expired">Ended</option>
          <option value="cancelled">Cancelled</option>
        </SelectField>
      </div>
      <Loaded query={query}>
        {({ items, hasMore }) =>
          items.length === 0 ? (
            <Panel>
              <Empty icon={SearchX} title="No subscriptions found">
                {(search || status) && "Try another search or show all states."}
              </Empty>
            </Panel>
          ) : (
            <>
              <SubscriptionList items={items} />
              {(page > 1 || hasMore) && (
                <nav aria-label="Pages" className="mt-4 flex items-center justify-between">
                  <Button
                    icon={ChevronLeft}
                    disabled={page === 1}
                    onClick={() => change({ page: page > 2 ? String(page - 1) : "" })}
                  >
                    Previous
                  </Button>
                  <span className="text-muted">Page {page}</span>
                  <Button disabled={!hasMore} onClick={() => change({ page: String(page + 1) })}>
                    Next
                    <ChevronRight className="size-[18px]" aria-hidden />
                  </Button>
                </nav>
              )}
            </>
          )
        }
      </Loaded>
    </>
  );
}

function NewSubscription() {
  const { actAsync } = useAct();
  const navigate = useNavigate();
  return (
    <FormDialog
      title="New subscription"
      description="Its bots start at once. The owner only has to invite them."
      submit="Create subscription"
      trigger={
        <Button look="primary" icon={Plus}>
          New subscription
        </Button>
      }
      onSend={async (data) => {
        const { subscription } = await actAsync(
          () =>
            api.post<Changed>("/subscriptions", {
              ownerId: read(data, "ownerId"),
              guildId: read(data, "guildId"),
              duration: read(data, "duration"),
              bots: Number(data.get("bots")),
            }),
          "The subscription is running.",
        );
        await navigate(`/subscriptions/${subscription.id}`);
      }}
    >
      {(errors) => (
        <>
          <TextField
            name="ownerId"
            label="Discord user ID of the owner"
            error={errors.ownerId}
            {...DISCORD_ID}
          />
          <TextField
            name="guildId"
            label="Discord server ID"
            error={errors.guildId}
            {...DISCORD_ID}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="duration"
              label="Time"
              defaultValue="1mo"
              required
              maxLength={10}
              hint="For example 7d, 1mo or 1y."
              error={errors.duration}
            />
            <TextField
              name="bots"
              label="Bots"
              type="number"
              min={1}
              max={100}
              defaultValue={1}
              required
              error={errors.bots}
            />
          </div>
        </>
      )}
    </FormDialog>
  );
}
