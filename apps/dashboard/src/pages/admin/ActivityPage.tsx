import type { AuditEntry } from "@umc/api/contract";
import { ScrollText } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useAudit, useLogChannels } from "../../lib/data";
import { formatMoment } from "../../lib/format";
import { Button, Empty, Loaded, PageHead, Panel, State } from "../../ui/basics";
import { SelectField } from "../../ui/forms";
import { PersonName } from "./PersonName";

export function ActivityPage() {
  const [category, setCategory] = useState("");
  // The oldest entry of each page that was left behind, to find the way back.
  const [trail, setTrail] = useState<number[]>([]);
  const categories = useLogChannels().data ?? [];
  const before = trail.at(-1);
  const query = useAudit(
    new URLSearchParams({
      limit: "50",
      ...(category ? { category } : {}),
      ...(before ? { before: String(before) } : {}),
    }).toString(),
  );
  return (
    <>
      <PageHead title="Activity">
        Who changed what, in Discord and here. Entries stay for a year.
      </PageHead>
      <div className="mb-5 max-w-72">
        <SelectField
          label="Kind"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            setTrail([]);
          }}
        >
          <option value="">Everything</option>
          {categories.map((entry) => (
            <option key={entry.category} value={entry.category}>
              {entry.label}
            </option>
          ))}
        </SelectField>
      </div>
      <Loaded query={query}>
        {({ items, hasMore }) => (
          <>
            {items.length === 0 ? (
              <Panel>
                <Empty icon={ScrollText} title="Nothing happened yet" />
              </Panel>
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
                {items.map((entry) => (
                  <Entry key={entry.id} entry={entry} />
                ))}
              </ul>
            )}
            {(hasMore || trail.length > 0) && (
              <nav aria-label="Pages" className="mt-4 flex justify-between">
                <Button disabled={trail.length === 0} onClick={() => setTrail(trail.slice(0, -1))}>
                  Newer
                </Button>
                <Button disabled={!hasMore} onClick={() => setTrail([...trail, items.at(-1)!.id])}>
                  Older
                </Button>
              </nav>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}

const words = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .toLowerCase();

function describe(value: unknown): string {
  if (Array.isArray(value)) return value.map(describe).join(", ");
  if (typeof value === "object" && value !== null) {
    return Object.entries(value)
      .map(([name, inner]) => `${words(name)} ${describe(inner)}`)
      .join(", ");
  }
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/** These stand above the details already. */
const KNOWN = new Set(["code", "subscriptionId", "botId", "guildId"]);

function Entry({ entry }: { entry: AuditEntry }) {
  const details = Object.entries(entry.details).filter(
    ([name, value]) => !KNOWN.has(name) && value !== null && value !== "",
  );
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <p className="font-medium">
          {entry.action}
          {entry.status === "failed" && (
            <span className="ms-3 font-normal">
              <State tone="bad">Failed</State>
            </span>
          )}
        </p>
        <time className="text-sm text-muted">{formatMoment(entry.createdAt)}</time>
      </div>
      <p className="text-muted">
        {entry.userId ? <By id={entry.userId} /> : "The system"}
        {entry.subscriptionId && (
          <>
            {", "}
            <Link
              to={`/subscriptions/${entry.subscriptionId}`}
              className="underline underline-offset-4"
            >
              subscription
            </Link>
          </>
        )}
        {entry.botId && (
          <>
            {", "}
            <Link to={`/bots/${entry.botId}`} className="underline underline-offset-4">
              bot
            </Link>
          </>
        )}
        {entry.licenseCode && `, ${entry.licenseCode}`}
      </p>
      {details.length > 0 && (
        <p className="mt-0.5 text-sm break-words text-muted">
          {details.map(([name, value]) => `${words(name)}: ${describe(value)}`).join(" · ")}
        </p>
      )}
    </li>
  );
}

const By = ({ id }: { id: string }) =>
  id.startsWith("service:") ? <>Program {id.slice("service:".length)}</> : <PersonName id={id} />;
