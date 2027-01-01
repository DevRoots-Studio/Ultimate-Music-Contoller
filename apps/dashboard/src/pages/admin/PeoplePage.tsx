import { Users } from "lucide-react";
import { api } from "../../lib/api";
import { useAct, useUsers } from "../../lib/data";
import { count, formatAgo } from "../../lib/format";
import { Avatar, Button, Empty, Loaded, PageHead, Panel, State } from "../../ui/basics";
import { FormDialog } from "../../ui/overlays";

export function PeoplePage() {
  const query = useUsers();
  const { act, actAsync, isBusy } = useAct();
  return (
    <>
      <PageHead title="People">Everyone who has signed in to this dashboard.</PageHead>
      <Loaded query={query}>
        {(users) =>
          users.length === 0 ? (
            <Panel>
              <Empty icon={Users} title="Nobody has signed in yet" />
            </Panel>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
              {users.map((user) => (
                <li key={user.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                  <Avatar url={user.avatarUrl} name={user.name} />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate font-medium">{user.name}</p>
                    <p className="truncate text-sm text-muted">{user.id}</p>
                  </div>
                  <div className="flex-1 basis-40">
                    {user.disabled ? (
                      <State tone="bad">Locked out</State>
                    ) : (
                      <span>
                        {user.isSystemOwner
                          ? "System owner"
                          : count(user.subscriptions, "subscription")}
                      </span>
                    )}
                    <p className="text-sm text-muted">
                      {user.lastLoginAt && `Signed in ${formatAgo(user.lastLoginAt)}`}
                    </p>
                  </div>
                  <div className="flex min-w-24 justify-end">
                    {user.disabled ? (
                      <Button
                        disabled={isBusy}
                        onClick={() =>
                          act(
                            () => api.patch(`/system/users/${user.id}`, { disabled: false }),
                            `${user.name} can sign in again.`,
                          )
                        }
                      >
                        Allow again
                      </Button>
                    ) : (
                      !user.isSystemOwner && (
                        <FormDialog
                          title={`Lock ${user.name} out`}
                          description="They are signed out everywhere and can't sign in to the dashboard. Their bots go on."
                          submit="Lock out"
                          danger
                          trigger={<Button>Lock out</Button>}
                          onSend={() =>
                            actAsync(
                              () => api.patch(`/system/users/${user.id}`, { disabled: true }),
                              `${user.name} is locked out.`,
                            )
                          }
                        />
                      )
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}
