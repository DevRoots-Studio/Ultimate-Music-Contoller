import type { LogChannel, Settings, Upkeep } from "@umc/api/contract";
import { CircleCheck, Download, Trash2, Wrench } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router";
import { API, api } from "../../lib/api";
import { useAct, useLogChannels, useSettings, useUpkeep } from "../../lib/data";
import { count, formatMoment, formatSize } from "../../lib/format";
import { Button, ButtonLink, IconButton, Loaded, PageHead, Panel, State } from "../../ui/basics";
import { Check, Form, read, SelectField, TextField } from "../../ui/forms";
import { FormDialog } from "../../ui/overlays";
import { Setting } from "../subscription/ManagePanel";
import { DISCORD_ID } from "../subscription/PeoplePanel";
import { Tabs } from "../subscription/SubscriptionPage";
import { PersonName } from "./PersonName";
import { Programs } from "./Programs";

const TABS: Record<string, () => React.ReactNode> = {
  general: General,
  logs: Logs,
  programs: Programs,
  upkeep: UpkeepPanel,
};

export function SettingsPage() {
  const { tab = "general" } = useParams();
  const Shown = TABS[tab] ?? General;
  return (
    <>
      <PageHead title="Settings" />
      <Tabs
        base="/system/settings"
        items={[
          ["", "General"],
          ["logs", "Log channels"],
          ["programs", "Programs"],
          ["upkeep", "Upkeep"],
        ]}
      />
      <Shown />
    </>
  );
}

function General() {
  return <Loaded query={useSettings()}>{(settings) => <GeneralForm settings={settings} />}</Loaded>;
}

function GeneralForm({ settings }: { settings: Settings }) {
  const { act, actAsync, isBusy } = useAct();
  const save = (changes: Partial<Settings>, done: string) =>
    actAsync(() => api.patch<Settings>("/system/settings", changes), done);
  const { ownerIds, fixedOwnerIds, accentColor } = settings;
  const [ownColor, setOwnColor] = useState(accentColor !== null);
  return (
    <div className="max-w-3xl space-y-5">
      <Panel>
        <h2 className="mb-4 text-lg font-semibold">Music bots</h2>
        <Form
          submit="Save"
          onSend={(data) =>
            save(
              {
                defaultLocale: read(data, "defaultLocale") as Settings["defaultLocale"],
                accentColor: ownColor ? read(data, "accentColor") : null,
                newComponents: data.get("newComponents") === "on",
                ramadanMode: data.get("ramadanMode") === "on",
              },
              "The settings are saved.",
            )
          }
        >
          {(errors) => (
            <>
              <SelectField
                name="defaultLocale"
                label="Language"
                defaultValue={settings.defaultLocale}
                hint="Servers can choose another one with /settings."
              >
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </SelectField>
              <div className="space-y-3">
                <Check
                  label="Own colour for messages"
                  hint="Otherwise the green of the logo is used."
                  checked={ownColor}
                  onChange={(event) => setOwnColor(event.target.checked)}
                />
                {ownColor && (
                  <TextField
                    name="accentColor"
                    type="color"
                    label="Colour"
                    className="h-11 max-w-24 p-1"
                    defaultValue={accentColor ?? "#1ad688"}
                    error={errors.accentColor}
                  />
                )}
              </div>
              <Check
                name="newComponents"
                label="Use Discord's newest components"
                hint="Switch this off if messages of the bots look broken or don't arrive."
                defaultChecked={settings.newComponents}
              />
              <Check
                name="ramadanMode"
                label="Ramadan mode"
                hint={
                  settings.contentGuardReady
                    ? "The bots refuse music and play recitations and lectures."
                    : "This needs RAMADAN_GUARD_API_KEY in the environment."
                }
                disabled={!settings.contentGuardReady && !settings.ramadanMode}
                defaultChecked={settings.ramadanMode}
              />
            </>
          )}
        </Form>
      </Panel>
      <Panel>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">System owners</h2>
          <FormDialog
            title="Add a system owner"
            description="They can do everything that you can, also remove you."
            submit="Add owner"
            trigger={<Button>Add an owner</Button>}
            onSend={(data) =>
              save(
                { ownerIds: [...ownerIds, read(data, "id") ?? ""] },
                "The system has a new owner.",
              )
            }
          >
            {(errors) => (
              <TextField
                name="id"
                label="Discord user ID"
                error={errors.ownerIds}
                {...DISCORD_ID}
              />
            )}
          </FormDialog>
        </div>
        <ul className="divide-y divide-line">
          {[...new Set([...fixedOwnerIds, ...ownerIds])].map((id) => (
            <li key={id} className="flex min-h-14 items-center justify-between gap-4 py-2">
              <span className="min-w-0">
                <PersonName id={id} />
                <span className="block text-sm text-muted">{id}</span>
              </span>
              {fixedOwnerIds.includes(id) ? (
                <span className="text-end text-sm text-muted">Set in the environment</span>
              ) : (
                <IconButton
                  icon={Trash2}
                  label={`Remove owner ${id}`}
                  disabled={isBusy}
                  onClick={() =>
                    act(
                      () =>
                        api.patch("/system/settings", {
                          ownerIds: ownerIds.filter((entry) => entry !== id),
                        }),
                      "The owner was removed.",
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Logs() {
  return (
    <Loaded query={useLogChannels()}>
      {(channels) => (
        <Panel className="max-w-3xl">
          <p className="mb-4 max-w-prose text-muted">
            The controller posts what happens in these Discord channels. Everything also stays under
            Activity.
          </p>
          <ul className="divide-y divide-line">
            {channels.map((channel) => (
              <LogRow key={channel.category} channel={channel} />
            ))}
          </ul>
        </Panel>
      )}
    </Loaded>
  );
}

function LogRow({ channel }: { channel: LogChannel }) {
  const { act, actAsync, isBusy } = useAct();
  const path = `/system/log-channels/${channel.category}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <span>
        <span className="block font-medium">{channel.label}</span>
        <State tone={channel.enabled ? "good" : "off"}>
          {channel.enabled ? `Channel ${channel.channelId}` : "Not posted"}
        </State>
      </span>
      <span className="flex gap-2">
        {channel.enabled && (
          <Button
            look="ghost"
            disabled={isBusy}
            onClick={() =>
              act(
                () => api.put(path, { channelId: null }),
                `${channel.label} are no longer posted.`,
              )
            }
          >
            Switch off
          </Button>
        )}
        <FormDialog
          title={channel.label}
          submit="Save channel"
          trigger={<Button>{channel.enabled ? "Change" : "Choose channel"}</Button>}
          onSend={(data) =>
            actAsync(
              () => api.put(path, { channelId: read(data, "channelId") }),
              "The channel is saved.",
            )
          }
        >
          {(errors) => (
            <TextField
              name="channelId"
              label="Discord channel ID"
              hint="The controller must be able to write there."
              defaultValue={channel.channelId ?? ""}
              error={errors.channelId}
              {...DISCORD_ID}
            />
          )}
        </FormDialog>
      </span>
    </li>
  );
}

const SCOPES: Record<string, string> = {
  notifications: "Saved notifications",
  audit: "Activity",
  licenses: "All codes",
  subscriptions: "All subscriptions and their bots",
  tokens: "All tokens and the bots that use them",
  all: "Everything",
};

function UpkeepPanel() {
  return <Loaded query={useUpkeep()}>{(upkeep) => <UpkeepView upkeep={upkeep} />}</Loaded>;
}

function UpkeepView({ upkeep }: { upkeep: Upkeep }) {
  const { act, actAsync, isBusy } = useAct();
  const { ok, issues, backups } = upkeep;
  return (
    <div className="max-w-3xl space-y-5">
      <Panel>
        <h2 className="mb-3 text-lg font-semibold">Data</h2>
        {ok ? (
          <p className="flex items-center gap-3 text-muted">
            <CircleCheck className="size-5 text-brand" aria-hidden />
            Everything fits together.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-line">
              {issues.map((issue) => (
                <li key={issue.problem} className="flex justify-between gap-4 py-2.5">
                  <span>
                    {issue.problem}
                    <span className="block text-sm text-muted">
                      {issue.canRepair ? "Can be repaired" : "Has to be solved by hand"}
                    </span>
                  </span>
                  <span className="text-muted">{count(issue.count, "time")}</span>
                </li>
              ))}
            </ul>
            <Button
              className="mt-4"
              look="primary"
              icon={Wrench}
              busy={isBusy}
              disabled={!issues.some((issue) => issue.canRepair)}
              onClick={() =>
                act(
                  () => api.post<{ repaired: number }>("/system/repair"),
                  ({ repaired }) => `${count(repaired, "entry", "entries")} repaired.`,
                )
              }
            >
              Repair data
            </Button>
          </>
        )}
      </Panel>
      <Panel>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Backups</h2>
            <p className="text-muted">One is made every day and kept for two weeks.</p>
          </div>
          <Button
            busy={isBusy}
            onClick={() => act(() => api.post("/system/backups"), "The backup is ready.")}
          >
            Make a backup
          </Button>
        </div>
        <ul className="max-h-96 divide-y divide-line overflow-y-auto">
          {backups.map((backup) => (
            <li key={backup.name} className="flex items-center justify-between gap-4 py-2">
              <span className="min-w-0">
                <span className="block">{formatMoment(backup.createdAt)}</span>
                <span className="block truncate text-sm text-muted">
                  {formatSize(backup.size)}, {backup.name}
                </span>
              </span>
              <a
                href={`${API}/system/backups/${encodeURIComponent(backup.name)}`}
                download
                aria-label={`Download the backup of ${formatMoment(backup.createdAt)}`}
                title="Download"
                className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-raised hover:text-text"
              >
                <Download className="size-[18px]" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel>
        <Setting
          title="Start over"
          action={
            <FormDialog
              title="Delete data"
              description="This can't be undone, but a backup is made first."
              submit="Delete for good"
              danger
              trigger={<Button look="danger">Delete data</Button>}
              onSend={(data) =>
                actAsync(
                  () =>
                    api.post<{ backup: string }>("/system/reset", {
                      scope: read(data, "scope"),
                      confirm: read(data, "confirm"),
                    }),
                  ({ backup }) => `Deleted. The backup is ${backup}.`,
                )
              }
            >
              {(errors) => (
                <>
                  <SelectField name="scope" label="What to delete">
                    {Object.entries(SCOPES).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </SelectField>
                  <TextField
                    name="confirm"
                    label="Write RESET to go on"
                    pattern="RESET"
                    title="Write RESET in capital letters."
                    required
                    error={errors.confirm}
                  />
                </>
              )}
            </FormDialog>
          }
        >
          Deletes one kind of data, or everything.{" "}
          <ButtonLink to="/system/activity" look="ghost" className="min-h-0 px-1">
            See who did what
          </ButtonLink>
        </Setting>
      </Panel>
    </div>
  );
}
