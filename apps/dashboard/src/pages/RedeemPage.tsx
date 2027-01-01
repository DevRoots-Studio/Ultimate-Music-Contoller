import type { Changed, CodeOffer } from "@umc/api/contract";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api } from "../lib/api";
import { useAct, useMine, useRedeemed } from "../lib/data";
import { count, formatDay } from "../lib/format";
import { Button, PageHead, Panel } from "../ui/basics";
import { Form, read, SelectField, TextField } from "../ui/forms";
import { nameOf } from "./states";
import { DISCORD_ID } from "./subscription/PeoplePanel";

/** First the code, then what it is worth and where it goes. */
export function RedeemPage() {
  const [query] = useSearchParams();
  const [offer, setOffer] = useState<CodeOffer | null>(null);
  return (
    <>
      <PageHead title="Redeem a code">
        A code gives you new music bots, or more time for the ones you have.
      </PageHead>
      <Panel className="max-w-xl">
        {offer ? (
          <Use offer={offer} into={query.get("into")} onBack={() => setOffer(null)} />
        ) : (
          <Form
            submit="Check code"
            onSend={async (data) => {
              setOffer(
                await api.post<CodeOffer>("/redeem/check", { code: read(data, "code") ?? "" }),
              );
            }}
          >
            {(errors) => (
              <TextField
                name="code"
                label="Your code"
                placeholder="UMC-XXXX-XXXX-XXXX"
                hint="Checking doesn't use it up."
                className="tracking-wide"
                defaultValue={query.get("code") ?? ""}
                required
                spellCheck={false}
                error={errors.code}
              />
            )}
          </Form>
        )}
      </Panel>
      <History />
    </>
  );
}

function Use({
  offer,
  into,
  onBack,
}: {
  offer: CodeOffer;
  into: string | null;
  onBack: () => void;
}) {
  const mine = useMine().data ?? [];
  const { actAsync } = useAct();
  const navigate = useNavigate();
  const [target, setTarget] = useState(into ?? "new");
  const known = target === "new" || mine.some(({ id }) => id === target);
  const chosen = known ? target : "new";
  return (
    <>
      <p className="mb-6 text-lg">
        This code gives <strong>{count(offer.bots, "music bot")}</strong> for{" "}
        <strong>{offer.durationText}</strong>.
      </p>
      <Form
        submit={chosen === "new" ? "Start the subscription" : "Add the time"}
        secondary={
          <Button look="ghost" onClick={onBack}>
            Other code
          </Button>
        }
        onSend={async (data) => {
          const { subscription } = await actAsync(
            () =>
              api.post<Changed>("/redeem", {
                code: offer.code,
                ...(chosen === "new"
                  ? { guildId: read(data, "guildId") }
                  : { subscriptionId: chosen }),
              }),
            chosen === "new"
              ? "Your bots are ready. Invite them to your server."
              : "The time was added.",
          );
          await navigate(`/subscriptions/${subscription.id}`);
        }}
      >
        {(errors) => (
          <>
            {mine.length > 0 && (
              <SelectField
                label="What to do with it"
                value={chosen}
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value="new">Start a new subscription</option>
                {mine.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    Add the time to {nameOf(entry)}
                  </option>
                ))}
              </SelectField>
            )}
            {chosen === "new" && (
              <TextField
                name="guildId"
                label="ID of your Discord server"
                hint="The bots only work there. In Discord, switch on Developer Mode, then right-click the server and choose Copy Server ID."
                error={errors.guildId}
                {...DISCORD_ID}
              />
            )}
          </>
        )}
      </Form>
    </>
  );
}

function History() {
  const used = useRedeemed().data ?? [];
  if (used.length === 0) return null;
  return (
    <section className="mt-10 max-w-xl">
      <h2 className="mb-3 text-lg font-semibold">Codes you have used</h2>
      <ul className="divide-y divide-line">
        {used.map((entry) => (
          <li
            key={`${entry.code}-${entry.createdAt}`}
            className="flex flex-wrap justify-between gap-x-6 py-3"
          >
            <span>
              {entry.subscriptionId ? (
                <Link
                  to={`/subscriptions/${entry.subscriptionId}`}
                  className="underline underline-offset-4"
                >
                  {entry.code}
                </Link>
              ) : (
                entry.code
              )}
            </span>
            <span className="text-muted">
              {entry.durationText}, {formatDay(entry.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
