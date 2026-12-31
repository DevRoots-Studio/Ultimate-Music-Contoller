import type { Token } from "@umc/api/contract";
import { Ban, CircleCheck, Ellipsis, KeyRound, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, ApiError } from "../../lib/api";
import { useAct, useTokens } from "../../lib/data";
import { count, formatAgo } from "../../lib/format";
import {
  Avatar,
  Button,
  Empty,
  IconButton,
  Loaded,
  PageHead,
  Panel,
  State,
  type Tone,
} from "../../ui/basics";
import { read, SelectField, TextArea, TextField } from "../../ui/forms";
import { ActionMenu, FormDialog } from "../../ui/overlays";
import { useToast } from "../../ui/toast";

const STATES: Record<Token["state"], [Tone, string]> = {
  available: ["good", "Free"],
  assigned: ["info", "In use"],
  broken: ["bad", "Doesn't work"],
  revoked: ["bad", "Revoked"],
  disabled: ["off", "Disabled"],
};

export function TokensPage() {
  const query = useTokens();
  const { actAsync, act, isBusy } = useAct();
  const say = useToast();
  const [state, setState] = useState("");
  return (
    <>
      <PageHead
        title="Tokens"
        actions={
          <>
            <Button
              icon={RefreshCw}
              busy={isBusy}
              onClick={() =>
                act(
                  () => api.post<{ checked: number; broken: number }>("/tokens/check"),
                  ({ checked, broken }) =>
                    broken > 0
                      ? `${count(checked, "token")} checked, ${broken} no longer work.`
                      : `${count(checked, "token")} checked, all of them work.`,
                )
              }
            >
              Check tokens
            </Button>
            <FormDialog
              title="Add tokens"
              description="One token per line. They are encrypted and never shown again."
              submit="Add tokens"
              trigger={
                <Button look="primary" icon={Plus}>
                  Add tokens
                </Button>
              }
              onSend={async (data) => {
                const { added, refused } = await actAsync(() =>
                  api.post<{
                    added: { name: string }[];
                    refused: { position: number; message: string }[];
                  }>("/tokens", { tokens: read(data, "tokens") ?? "" }),
                );
                const problems = refused.map((entry) => `Line ${entry.position}: ${entry.message}`);
                if (added.length === 0) throw new ApiError(422, problems.join(" "));
                say(
                  problems.length > 0 ? "warning" : "success",
                  [`${count(added.length, "token")} added.`, ...problems].join(" "),
                );
              }}
            >
              {(errors) => (
                <TextArea
                  name="tokens"
                  label="Bot tokens"
                  required
                  rows={6}
                  spellCheck={false}
                  autoComplete="off"
                  error={errors.tokens}
                  hint="Each one is checked with Discord before it is saved."
                />
              )}
            </FormDialog>
          </>
        }
      >
        {query.data &&
          `Each token is one Discord bot. ${query.data.stock.available} of ${query.data.stock.total} are free for new subscriptions.`}
      </PageHead>
      <Loaded query={query}>
        {({ items }) => {
          const shown = items.filter((token) => !state || token.state === state);
          if (items.length === 0) {
            return (
              <Panel>
                <Empty icon={KeyRound} title="No tokens yet">
                  Create an application in Discord's developer portal, copy the token of its bot and
                  add it here.
                </Empty>
              </Panel>
            );
          }
          return (
            <>
              <div className="mb-4 max-w-56">
                <SelectField
                  label="State"
                  value={state}
                  onChange={(event) => setState(event.target.value)}
                >
                  <option value="">All ({items.length})</option>
                  {Object.entries(STATES).map(([value, [, label]]) => {
                    const amount = items.filter((token) => token.state === value).length;
                    return (
                      amount > 0 && (
                        <option key={value} value={value}>
                          {label} ({amount})
                        </option>
                      )
                    );
                  })}
                </SelectField>
              </div>
              <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
                {shown.map((token) => (
                  <Row key={token.clientId} token={token} />
                ))}
              </ul>
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function Row({ token }: { token: Token }) {
  const { act, actAsync } = useAct();
  const [tone, label] = STATES[token.state];
  const path = `/tokens/${token.clientId}`;
  const name = token.name ?? token.clientId;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <Avatar url={token.avatarUrl} name={name} />
      <div className="min-w-0">
        <p className="truncate font-medium">{name}</p>
        <p className="truncate text-sm text-muted">{token.clientId}</p>
      </div>
      <div className="col-start-2 min-w-0 sm:col-start-auto">
        <State tone={tone}>{label}</State>
        <p className="truncate text-sm text-muted">
          {token.lastValidationError ??
            (token.botId && token.subscriptionId ? (
              <Link to={`/bots/${token.botId}`} className="underline underline-offset-4">
                Open its bot
              </Link>
            ) : (
              token.lastValidatedAt && `Checked ${formatAgo(token.lastValidatedAt)}`
            ))}
        </p>
      </div>
      <div className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto">
        <ActionMenu
          trigger={<IconButton icon={Ellipsis} label={`Actions for ${name}`} />}
          items={[
            {
              label: "Enter a new token",
              icon: KeyRound,
              dialog: {
                title: `New token for ${name}`,
                description:
                  "For when you have reset it in Discord. It must belong to the same bot.",
                submit: "Save token",
                onSend: (data) =>
                  actAsync(
                    () => api.put(`${path}/secret`, { token: read(data, "token") ?? "" }),
                    "The new token works.",
                  ),
                children: (errors) => (
                  <TextField
                    name="token"
                    type="password"
                    label="Bot token"
                    required
                    autoComplete="off"
                    error={errors.token}
                  />
                ),
              },
            },
            token.state === "disabled"
              ? {
                  label: "Enable",
                  icon: CircleCheck,
                  onSelect: () =>
                    act(() => api.patch(path, { enabled: true }), `${name} can be used again.`),
                }
              : {
                  label: "Disable",
                  icon: Ban,
                  disabled: token.botId !== null,
                  onSelect: () =>
                    act(() => api.patch(path, { enabled: false }), `${name} won't be used.`),
                },
            {
              label: "Delete",
              icon: Trash2,
              danger: true,
              disabled: token.botId !== null,
              dialog: {
                title: `Delete ${name}`,
                description: "Only the token here is deleted, not the bot in Discord.",
                submit: "Delete token",
                danger: true,
                onSend: () => actAsync(() => api.delete(path), `${name} was deleted.`),
              },
            },
          ]}
        />
      </div>
    </li>
  );
}
