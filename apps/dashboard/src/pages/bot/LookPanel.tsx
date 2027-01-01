import type { Bot, Profile } from "@umc/api/contract";
import { useState } from "react";
import { api } from "../../lib/api";
import { useAct } from "../../lib/data";
import { Avatar, cn, Panel } from "../../ui/basics";
import { Form, SelectField, TextField } from "../../ui/forms";
import { useToast } from "../../ui/toast";

const STATUS = {
  ONLINE: ["Online", "bg-[#23a55a]"],
  IDLE: ["Idle", "bg-[#f0b232]"],
  DND: ["Do not disturb", "bg-[#f23f43]"],
  INVISIBLE: ["Invisible", "bg-[#80848e]"],
} as const;
const ACTIVITY = {
  LISTENING: "Listening to",
  PLAYING: "Playing",
  WATCHING: "Watching",
  COMPETING: "Competing in",
  CUSTOM: "",
} as const;

type Draft = Record<keyof Omit<Profile, "permChannelId">, string>;

const draftOf = (bot: Bot): Draft => ({
  name: bot.profile.name ?? bot.name,
  avatarUrl: bot.profile.avatarUrl ?? "",
  bannerUrl: bot.profile.bannerUrl ?? "",
  statusText: bot.profile.statusText?.toUpperCase() ?? "ONLINE",
  activityType: bot.profile.activityType ?? "LISTENING",
  activity: bot.profile.activity ?? "",
  controlPanelImageUrl: bot.profile.controlPanelImageUrl ?? "",
});

/** The form and, next to it, how the bot will look in Discord. */
export function LookPanel({ bot }: { bot: Bot }) {
  const { actAsync } = useAct();
  const say = useToast();
  const [draft, setDraft] = useState(() => draftOf(bot));
  const set = (field: keyof Draft) => (event: { target: { value: string } }) =>
    setDraft((before) => ({ ...before, [field]: event.target.value }));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Panel>
        <Form
          submit="Save the look"
          onSend={async () => {
            const saved = draftOf(bot);
            // Discord limits new names and pictures, so only what is different goes out.
            const changes = Object.fromEntries(
              Object.entries(draft)
                .filter(([field, value]) => value.trim() !== saved[field as keyof Draft])
                .map(([field, value]) => [field, value.trim() || null]),
            );
            if (Object.keys(changes).length === 0) {
              say("success", "Nothing was changed.");
              return;
            }
            const { warnings, bot: after } = await actAsync(() =>
              api.patch<{ bot: Bot; warnings: string[] }>(`/bots/${bot.id}/profile`, changes),
            );
            setDraft(draftOf(after));
            if (warnings.length > 0) say("warning", `Saved, but: ${warnings.join(" ")}`);
            else say("success", "The new look is saved.");
          }}
        >
          {(errors) => (
            <>
              <TextField
                label="Name"
                value={draft.name}
                onChange={set("name")}
                minLength={2}
                maxLength={32}
                required
                hint="Discord allows two new names per hour."
                error={errors.name}
              />
              <TextField
                label="Link to a picture"
                type="url"
                value={draft.avatarUrl}
                onChange={set("avatarUrl")}
                placeholder="https://"
                hint="PNG, JPEG or GIF, at most 8 MB. In Discord, /dashboard also takes an upload."
                error={errors.avatarUrl}
              />
              <TextField
                label="Link to a banner"
                type="url"
                value={draft.bannerUrl}
                onChange={set("bannerUrl")}
                placeholder="https://"
                error={errors.bannerUrl}
              />
              <div className="grid gap-5 sm:grid-cols-2">
                <SelectField label="Status" value={draft.statusText} onChange={set("statusText")}>
                  {Object.entries(STATUS).map(([value, [label]]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="Kind of activity"
                  value={draft.activityType}
                  onChange={set("activityType")}
                >
                  {Object.entries(ACTIVITY).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label || "Only the text"}
                    </option>
                  ))}
                </SelectField>
              </div>
              <TextField
                label="Activity"
                value={draft.activity}
                onChange={set("activity")}
                maxLength={128}
                hint="Empty shows the song that plays."
                error={errors.activity}
              />
              <TextField
                label="Link to a picture for the player"
                type="url"
                value={draft.controlPanelImageUrl}
                onChange={set("controlPanelImageUrl")}
                placeholder="https://"
                hint="It shows below every song in Discord."
                error={errors.controlPanelImageUrl}
              />
            </>
          )}
        </Form>
      </Panel>
      <Preview bot={bot} draft={draft} />
    </div>
  );
}

const isLink = (value: string) => /^https:\/\/\S+\.\S+/.test(value);

function Preview({ bot, draft }: { bot: Bot; draft: Draft }) {
  const status = STATUS[draft.statusText as keyof typeof STATUS] ?? STATUS.ONLINE;
  const activity = draft.activity || bot.playing?.title || "/play";
  const kind = ACTIVITY[draft.activityType as keyof typeof ACTIVITY] ?? "";
  return (
    <figure className="lg:sticky lg:top-6">
      <figcaption className="mb-2 text-muted">How it looks in Discord</figcaption>
      <div className="overflow-hidden rounded-lg border border-line bg-[#232428] text-[#f2f3f5]">
        <div
          className="h-24 bg-[#0da366] bg-cover bg-center"
          style={
            isLink(draft.bannerUrl)
              ? { backgroundImage: `url(${JSON.stringify(draft.bannerUrl)})` }
              : undefined
          }
        />
        <div className="px-4 pb-4">
          <div className="relative -mt-10 w-fit rounded-full border-[6px] border-[#232428]">
            <Avatar
              key={draft.avatarUrl}
              url={isLink(draft.avatarUrl) ? draft.avatarUrl : bot.avatarUrl}
              name={draft.name}
              className="size-19 rounded-full text-2xl"
            />
            <span
              className={cn(
                "absolute end-0 bottom-0 size-6 rounded-full border-[5px] border-[#232428]",
                status[1],
              )}
            />
          </div>
          <p className="mt-2 text-xl font-semibold break-words">
            {draft.name || "Without a name"}{" "}
            <span className="ms-1 inline-block rounded-sm bg-[#5865f2] px-1.5 py-0.5 align-middle text-xs font-medium text-white">
              APP
            </span>
          </p>
          <p className="mt-1 text-sm break-words text-[#dbdee1]">
            {kind} <span className={cn(kind && "font-medium")}>{activity}</span>
          </p>
          <p className="sr-only">Status: {status[0]}</p>
        </div>
      </div>
    </figure>
  );
}
