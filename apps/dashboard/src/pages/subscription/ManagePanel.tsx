import type { Changed, Me, SubscriptionDetails } from "@umc/api/contract";
import { useNavigate } from "react-router";
import type { ReactNode } from "react";
import { api } from "../../lib/api";
import { useAct } from "../../lib/data";
import { formatMoment } from "../../lib/format";
import { Button, ButtonLink, Panel } from "../../ui/basics";
import { Form, read, TextField } from "../../ui/forms";
import { FormDialog } from "../../ui/overlays";
import { DISCORD_ID } from "./PeoplePanel";

/** A line with what something does on one side and its button on the other. */
export const Setting = ({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action: ReactNode;
}) => (
  <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4 first:pt-0 last:pb-0">
    <div className="min-w-0 flex-1 basis-64">
      <h3 className="font-medium">{title}</h3>
      <div className="max-w-prose text-muted">{children}</div>
    </div>
    <div className="flex flex-wrap gap-2">{action}</div>
  </div>
);

export function ManagePanel({ me, entry }: { me: Me; entry: SubscriptionDetails }) {
  const { act, actAsync, isBusy } = useAct();
  const navigate = useNavigate();
  const path = `/subscriptions/${entry.id}`;
  const isFrozen = entry.status === "frozen";
  return (
    <div className="space-y-5">
      <Panel>
        <h2 className="mb-4 text-lg font-semibold">Commands in chat</h2>
        <Form
          key={entry.prefix}
          submit="Save prefix"
          className="max-w-lg"
          onSend={(data) =>
            actAsync(
              () => api.patch<Changed>(path, { prefix: read(data, "prefix") ?? "" }),
              "The prefix is saved.",
            )
          }
        >
          {(errors) => (
            <TextField
              name="prefix"
              label="Prefix"
              defaultValue={entry.prefix}
              maxLength={5}
              className="max-w-32"
              hint="With ! people write !play. Without one, play alone works. Slash commands always work."
              error={errors.prefix}
            />
          )}
        </Form>
      </Panel>

      <Panel className="divide-y divide-line">
        <Setting
          title="More time"
          action={<ButtonLink to={`/redeem?into=${entry.id}`}>Redeem a code</ButtonLink>}
        >
          A code adds its time to the end of this subscription.
        </Setting>
        <Setting
          title={isFrozen ? "This subscription is frozen" : "Freeze"}
          action={
            isFrozen ? (
              <Button
                look="primary"
                busy={isBusy}
                onClick={() =>
                  act(() => api.post(`${path}/unfreeze`), "The subscription runs again.")
                }
              >
                Unfreeze
              </Button>
            ) : (
              <FormDialog
                title="Freeze the subscription"
                description="The bots go offline and the time stops until you unfreeze it. This is possible once."
                submit="Freeze it"
                confirm="I know that I can only do this once"
                trigger={
                  <Button disabled={!entry.isRunning || (entry.freezeUsed && !me.isSystemOwner)}>
                    Freeze
                  </Button>
                }
                onSend={() =>
                  actAsync(() => api.post(`${path}/freeze`), "The subscription is frozen.")
                }
              />
            )
          }
        >
          {isFrozen
            ? `The time stopped on ${formatMoment(entry.freezeStartedAt!)}. Unfreeze it to get the bots back.`
            : entry.freezeUsed
              ? "You have already used this."
              : "Stops the time and the bots, for example during holidays. It is possible once."}
        </Setting>
        <Setting
          title="Give to someone else"
          action={
            <FormDialog
              title="Give the subscription to someone else"
              description="The new owner gets everything. You lose access unless they make you an admin."
              submit="Give it away"
              danger
              confirm="I want to give it away"
              trigger={<Button>Give away</Button>}
              onSend={async (data) => {
                await actAsync(
                  () => api.post(`${path}/transfer`, { userId: read(data, "userId") }),
                  "The subscription has a new owner.",
                );
                if (!me.isSystemOwner) await navigate("/");
              }}
            >
              {(errors) => (
                <TextField
                  name="userId"
                  label="Discord user ID of the new owner"
                  error={errors.userId}
                  {...DISCORD_ID}
                />
              )}
            </FormDialog>
          }
        >
          For when someone else takes care of the bots from now on.
        </Setting>
      </Panel>

      {me.isSystemOwner && <SystemTools entry={entry} />}

      <Panel>
        <h2 className="mb-3 text-lg font-semibold">Details</h2>
        <dl className="grid gap-x-8 gap-y-1 text-muted sm:grid-cols-[max-content_1fr] [&_dd]:break-all [&_dd]:text-text">
          <dt>Subscription ID</dt>
          <dd>{entry.id}</dd>
          <dt>Server ID</dt>
          <dd>{entry.guildId}</dd>
          <dt>Started</dt>
          <dd>{formatMoment(entry.startsAt)}</dd>
          <dt>Ends</dt>
          <dd>{formatMoment(entry.endsAt)}</dd>
        </dl>
      </Panel>
    </div>
  );
}

function SystemTools({ entry }: { entry: SubscriptionDetails }) {
  const { actAsync } = useAct();
  const navigate = useNavigate();
  const path = `/subscriptions/${entry.id}`;
  const isOver = entry.status === "cancelled" || entry.status === "expired";
  const time =
    (required = true) =>
    (errors: Record<string, string>) => (
      <TextField
        name="duration"
        label="Time"
        required={required}
        maxLength={10}
        hint={`For example 12h, 7d, 2w, 1mo or 1y.${required ? "" : " Empty keeps the time that was left."}`}
        error={errors.duration}
      />
    );
  const amount = (label: string, value: number) => (errors: Record<string, string>) => (
    <TextField
      name="amount"
      type="number"
      min={1}
      max={100}
      label={label}
      defaultValue={value}
      required
      error={errors.amount}
    />
  );
  const sendTime = (action: string, done: string) => (data: FormData) =>
    actAsync(() => api.post(`${path}/${action}`, { duration: read(data, "duration") }), done);
  return (
    <Panel className="divide-y divide-line">
      <h2 className="pb-4 text-lg font-semibold">For system owners</h2>
      <Setting
        title="Time"
        action={
          isOver ? (
            <FormDialog
              title="Restore the subscription"
              submit="Restore"
              trigger={<Button look="primary">Restore</Button>}
              onSend={sendTime("restore", "The subscription is back.")}
            >
              {time(false)}
            </FormDialog>
          ) : (
            <>
              <FormDialog
                title="Add time"
                submit="Add time"
                trigger={<Button>Add time</Button>}
                onSend={sendTime("extend", "The time was added.")}
              >
                {time()}
              </FormDialog>
              <FormDialog
                title="Take time away"
                description="If nothing is left, the subscription ends now."
                submit="Take it away"
                danger
                trigger={<Button>Take time away</Button>}
                onSend={sendTime("reduce", "The time was taken away.")}
              >
                {time()}
              </FormDialog>
            </>
          )
        }
      >
        {isOver ? "This subscription has ended." : "Changes the day on which it ends."}
      </Setting>
      <Setting
        title="Bots"
        action={
          <>
            <FormDialog
              title="Add bots"
              description="They come from the free tokens in the stock."
              submit="Add bots"
              trigger={<Button disabled={entry.bots.length >= entry.maxBots}>Add bots</Button>}
              onSend={(data) =>
                actAsync(
                  () => api.post(`${path}/bots`, { amount: Number(data.get("amount")) }),
                  "The bots were added.",
                )
              }
            >
              {amount("How many", 1)}
            </FormDialog>
            <FormDialog
              title="Change the limit"
              submit="Save limit"
              trigger={<Button>Change limit</Button>}
              onSend={(data) =>
                actAsync(
                  () => api.post(`${path}/limit`, { amount: Number(data.get("amount")) }),
                  "The limit is saved.",
                )
              }
            >
              {amount("Highest number of bots", entry.maxBots)}
            </FormDialog>
          </>
        }
      >
        {entry.bots.length} of {entry.maxBots} places are used.
      </Setting>
      <Setting
        title="End it"
        action={
          <>
            {entry.status !== "cancelled" && (
              <FormDialog
                title="Cancel the subscription"
                description="Its bots stop. You can restore it later with the time that was left."
                submit="Cancel subscription"
                danger
                trigger={<Button>Cancel</Button>}
                onSend={() =>
                  actAsync(() => api.post(`${path}/cancel`), "The subscription is cancelled.")
                }
              />
            )}
            <FormDialog
              title="Delete the subscription"
              description="The subscription, its admins and the look of its bots are gone for good. The tokens go back into the stock."
              submit="Delete for good"
              danger
              confirm="I want to delete it for good"
              trigger={<Button look="danger">Delete</Button>}
              onSend={async () => {
                await actAsync(() => api.delete(path), "The subscription was deleted.");
                await navigate("/system/subscriptions");
              }}
            />
          </>
        }
      >
        Cancelling can be undone. Deleting can't.
      </Setting>
    </Panel>
  );
}
