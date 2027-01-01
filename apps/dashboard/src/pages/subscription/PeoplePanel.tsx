import type { Person, SubscriptionDetails } from "@umc/api/contract";
import { UserMinus, UserPlus } from "lucide-react";
import { api } from "../../lib/api";
import { useAct } from "../../lib/data";
import { Avatar, Button, IconButton, Panel } from "../../ui/basics";
import { read, TextField } from "../../ui/forms";
import { FormDialog } from "../../ui/overlays";

export const DISCORD_ID = {
  inputMode: "numeric",
  pattern: "\\d{17,20}",
  title: "A Discord ID has 17 to 20 digits.",
  required: true,
} as const;

export function PeoplePanel({ entry }: { entry: SubscriptionDetails }) {
  const { act, actAsync, isBusy } = useAct();
  const canChange = entry.level !== "admin";
  const path = `/subscriptions/${entry.id}/admins`;
  return (
    <Panel>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-prose text-muted">
          Admins start and stop the bots, control the music and change how the bots look. Only the
          owner can add admins, freeze the time or give the subscription away.
        </p>
        {canChange && (
          <FormDialog
            title="Add an admin"
            description="They see this subscription the next time they open the dashboard."
            submit="Add admin"
            trigger={<Button icon={UserPlus}>Add an admin</Button>}
            onSend={(data) =>
              actAsync(
                () => api.post(path, { userId: read(data, "userId") }),
                "The admin was added.",
              )
            }
          >
            {(errors) => (
              <TextField
                name="userId"
                label="Discord user ID"
                hint="In Discord, switch on Developer Mode, then right-click the person and choose Copy User ID."
                error={errors.userId}
                {...DISCORD_ID}
              />
            )}
          </FormDialog>
        )}
      </div>
      <ul className="divide-y divide-line">
        <Row person={entry.owner} role="Owner" />
        {entry.admins.map((person) => (
          <Row key={person.id} person={person} role="Admin">
            {canChange && (
              <IconButton
                icon={UserMinus}
                label={`Remove ${person.name ?? person.id} as an admin`}
                disabled={isBusy}
                onClick={() =>
                  act(
                    () => api.delete(`${path}/${person.id}`),
                    `${person.name ?? person.id} is no longer an admin.`,
                  )
                }
              />
            )}
          </Row>
        ))}
      </ul>
    </Panel>
  );
}

function Row({
  person,
  role,
  children,
}: {
  person: Person;
  role: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-4 py-3">
      <Avatar url={person.avatarUrl} name={person.name ?? "?"} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{person.name ?? "Unknown person"}</span>
        <span className="block truncate text-sm text-muted">{person.id}</span>
      </span>
      <span className="text-muted">{role}</span>
      <span className="flex w-10 justify-end">{children}</span>
    </li>
  );
}
