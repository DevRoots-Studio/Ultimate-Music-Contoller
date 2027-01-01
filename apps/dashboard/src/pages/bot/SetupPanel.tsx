import type { Bot, Me } from "@umc/api/contract";
import { useNavigate } from "react-router";
import { api } from "../../lib/api";
import { useAct, usePlayer, useTokens } from "../../lib/data";
import { count } from "../../lib/format";
import { Button, OutsideLink, Panel } from "../../ui/basics";
import { Check, Fieldset, Form, read, SelectField, TextField } from "../../ui/forms";
import { FormDialog } from "../../ui/overlays";
import { useToast } from "../../ui/toast";
import { Setting } from "../subscription/ManagePanel";

const PARTS: Record<string, { label: string; fields: string[]; preset: boolean }> = {
  name: { label: "Name", fields: ["name"], preset: false },
  avatar: { label: "Picture", fields: ["avatarUrl"], preset: true },
  banner: { label: "Banner", fields: ["bannerUrl"], preset: true },
  status: {
    label: "Status and activity",
    fields: ["statusText", "activity", "activityType"],
    preset: true,
  },
  player: { label: "Picture in the player", fields: ["controlPanelImageUrl"], preset: true },
};

export function SetupPanel({ me, bot, others }: { me: Me; bot: Bot; others: number }) {
  const { actAsync } = useAct();
  const say = useToast();
  const channels = usePlayer(bot.id).data?.player?.channels ?? [];
  const saved = bot.profile.permChannelId;
  const isListed = channels.some(({ id }) => id === saved);
  return (
    <div className="space-y-5">
      <Panel>
        <h2 className="mb-4 text-lg font-semibold">Where it waits</h2>
        <Form
          key={`${saved}-${channels.length}`}
          submit="Save channel"
          className="max-w-lg"
          onSend={(data) =>
            actAsync(
              () => api.patch(`/bots/${bot.id}/profile`, { permChannelId: read(data, "channel") }),
              "The channel is saved.",
            )
          }
        >
          {(errors) => (
            <SelectField
              name="channel"
              label="Permanent voice channel"
              defaultValue={saved ?? ""}
              hint={
                channels.length > 0
                  ? "The bot goes back there when the music ends."
                  : "Start the bot and invite it to see the channels of the server."
              }
              error={errors.permChannelId}
            >
              <option value="">None, it leaves when the music ends</option>
              {saved && !isListed && <option value={saved}>Channel {saved}</option>}
              {channels.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
          )}
        </Form>
      </Panel>

      <Panel className="divide-y divide-line">
        <Setting
          title="Invite link"
          action={<OutsideLink href={bot.inviteUrl}>Open in Discord</OutsideLink>}
        >
          {bot.isInServer
            ? `It is in ${bot.serverName}. Use the link if someone removes it.`
            : "Adds the bot to the server of this subscription."}
        </Setting>
        <Setting
          title="Same look for all"
          action={
            <FormDialog
              title="Copy the look"
              description={`${count(others, "other bot")} of this subscription ${others === 1 ? "gets" : "get"} the same.`}
              submit="Copy"
              trigger={<Button disabled={others < 1}>Copy to all bots</Button>}
              onSend={async (data) => {
                const fields = data.getAll("part").flatMap((part) => PARTS[String(part)]!.fields);
                const { updated, warnings } = await actAsync(() =>
                  api.post<{ updated: number; warnings: string[] }>(
                    `/bots/${bot.id}/profile/copy`,
                    { fields },
                  ),
                );
                const reasons = [...new Set(warnings)].join(" ");
                if (reasons) say("warning", `Copied to ${count(updated, "bot")}, but: ${reasons}`);
                else say("success", `Copied to ${count(updated, "bot")}.`);
              }}
            >
              {() => (
                <Fieldset legend="What to copy">
                  {Object.entries(PARTS).map(([value, { label, preset }]) => (
                    <Check
                      key={value}
                      name="part"
                      value={value}
                      label={label}
                      defaultChecked={preset}
                    />
                  ))}
                </Fieldset>
              )}
            </FormDialog>
          }
        >
          Gives the other bots of this subscription the look of this one.
        </Setting>
      </Panel>

      {bot.online && bot.readsChat === false && (
        <Panel className="border-warn/50">
          <h2 className="font-medium">It can't read commands in chat</h2>
          <p className="mt-1 max-w-prose text-muted">
            Slash commands work. For commands in chat, switch on “Message Content Intent” for this
            bot in Discord's developer portal and restart it.
          </p>
        </Panel>
      )}

      {me.isSystemOwner && <SystemTools bot={bot} />}

      <p className="text-muted">
        Bot ID {bot.id}
        {bot.ping !== null && `, answers in ${bot.ping} ms`}
      </p>
    </div>
  );
}

function SystemTools({ bot }: { bot: Bot }) {
  const { actAsync } = useAct();
  const navigate = useNavigate();
  const free = useTokens().data?.items.filter((token) => token.state === "available") ?? [];
  return (
    <Panel className="divide-y divide-line">
      <h2 className="pb-4 text-lg font-semibold">For system owners</h2>
      <Setting
        title="Another account"
        action={
          <FormDialog
            title="Change the account"
            description="Another Discord account takes this place and gets the same look. It has to be invited to the server."
            submit="Change account"
            trigger={<Button disabled={free.length === 0}>Change account</Button>}
            onSend={async (data) => {
              const { bot: after } = await actAsync(
                () =>
                  api.put<{ bot: Bot }>(`/bots/${bot.id}/account`, {
                    clientId: read(data, "clientId"),
                  }),
                "The account was changed. Invite the new one now.",
              );
              await navigate(`/bots/${after.id}/setup`, { replace: true });
            }}
          >
            {(errors) => (
              <SelectField name="clientId" label="New account" error={errors.clientId}>
                {free.map(({ clientId, name }) => (
                  <option key={clientId} value={clientId}>
                    {name ?? clientId}
                  </option>
                ))}
              </SelectField>
            )}
          </FormDialog>
        }
      >
        {free.length === 0
          ? "There is no free token in the stock."
          : "For when Discord has blocked this one, or its token is lost."}
      </Setting>
      <Setting
        title="Move"
        action={
          <FormDialog
            title="Move the bot"
            submit="Move bot"
            trigger={<Button>Move</Button>}
            onSend={(data) =>
              actAsync(
                () =>
                  api.post(`/bots/${bot.id}/move`, {
                    subscriptionId: read(data, "subscriptionId"),
                  }),
                "The bot moved.",
              )
            }
          >
            {(errors) => (
              <TextField
                name="subscriptionId"
                label="ID of the other subscription"
                hint="You find it under Manage of that subscription."
                required
                error={errors.subscriptionId}
              />
            )}
          </FormDialog>
        }
      >
        To another subscription, which may be in another server.
      </Setting>
      <Setting
        title="Remove"
        action={
          <FormDialog
            title={`Remove ${bot.name}`}
            description="The bot stops and loses its look. Its token goes back into the stock."
            submit="Remove bot"
            danger
            trigger={<Button look="danger">Remove</Button>}
            onSend={async () => {
              await actAsync(() => api.delete(`/bots/${bot.id}`), `${bot.name} was removed.`);
              await navigate(`/subscriptions/${bot.subscriptionId}`);
            }}
          />
        }
      >
        Frees its place in the subscription.
      </Setting>
    </Panel>
  );
}
