import type { Scope, ServiceAccount } from "@umc/api/contract";
import {
  Ban,
  CircleCheck,
  Copy,
  Ellipsis,
  KeyRound,
  Pencil,
  Plus,
  Trash2,
  Webhook,
} from "lucide-react";
import { useState } from "react";
import { api } from "../../lib/api";
import { useAct, usePrograms } from "../../lib/data";
import { formatAgo } from "../../lib/format";
import { Button, Empty, IconButton, Loaded, Panel, State } from "../../ui/basics";
import { Check, Fieldset, read, TextField } from "../../ui/forms";
import { ActionMenu, Dialog, FormDialog } from "../../ui/overlays";
import { useCopy } from "./CodesPage";

const SCOPES: Record<Scope, string> = {
  read: "Look at everything",
  subscriptions: "Change subscriptions",
  bots: "Control bots and music",
  tokens: "Change tokens",
  licenses: "Create and disable codes",
  system: "Change settings, make backups, delete data",
};

const scopesIn = (data: FormData) => data.getAll("scope") as Scope[];

const ScopeFields = ({ chosen, error }: { chosen: Scope[]; error?: string }) => (
  <Fieldset legend="What it may do">
    {Object.entries(SCOPES).map(([value, label]) => (
      <Check
        key={value}
        name="scope"
        value={value}
        label={label}
        defaultChecked={chosen.includes(value as Scope)}
      />
    ))}
    {error && <p className="text-sm text-bad">{error}</p>}
  </Fieldset>
);

/** Other programs that use the API, such as a shop that creates codes. */
export function Programs() {
  const query = usePrograms();
  const { act, actAsync } = useAct();
  const copy = useCopy();
  const [made, setMade] = useState<{ account: ServiceAccount; secret: string } | null>(null);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <p className="max-w-prose text-muted">
          Another program, such as a shop, can use the API with its own key. Give it only the rights
          that it needs.
        </p>
        <FormDialog
          title="Add a program"
          submit="Add program"
          trigger={
            <Button look="primary" icon={Plus}>
              Add a program
            </Button>
          }
          onSend={async (data) =>
            setMade(
              await actAsync(() =>
                api.post<{ account: ServiceAccount; secret: string }>("/system/programs", {
                  id: read(data, "id") ?? "",
                  name: read(data, "name") ?? "",
                  scopes: scopesIn(data),
                }),
              ),
            )
          }
        >
          {(errors) => (
            <>
              <TextField
                name="name"
                label="Name"
                placeholder="Shop"
                required
                maxLength={120}
                error={errors.name}
              />
              <TextField
                name="id"
                label="ID"
                placeholder="shop"
                required
                pattern="[\w:\-]{3,64}"
                title="3 to 64 letters, digits, : _ or -"
                hint="The program sends it with every request."
                error={errors.id}
              />
              <ScopeFields chosen={["read"]} error={errors.scopes} />
            </>
          )}
        </FormDialog>
      </div>
      <Loaded query={query}>
        {(programs) =>
          programs.length === 0 ? (
            <Panel>
              <Empty icon={Webhook} title="No programs use the API" />
            </Panel>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
              {programs.map((program) => {
                const path = `/system/programs/${encodeURIComponent(program.id)}`;
                const { name, scopes, disabled } = program;
                return (
                  <li key={program.id} className="flex items-center gap-4 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {name} <span className="font-normal text-muted">{program.id}</span>
                      </p>
                      <p className="text-muted">
                        {scopes.map((scope) => SCOPES[scope]).join(", ")}
                      </p>
                      {disabled ? (
                        <State tone="off">Disabled</State>
                      ) : (
                        <p className="text-sm text-muted">
                          {program.lastUsedAt
                            ? `Last used ${formatAgo(program.lastUsedAt)}`
                            : "Never used"}
                        </p>
                      )}
                    </div>
                    <ActionMenu
                      trigger={<IconButton icon={Ellipsis} label={`Actions for ${name}`} />}
                      items={[
                        {
                          label: "Edit",
                          icon: Pencil,
                          dialog: {
                            title: `Edit ${name}`,
                            submit: "Save program",
                            onSend: (data) =>
                              actAsync(
                                () =>
                                  api.patch(path, {
                                    name: read(data, "name") ?? "",
                                    scopes: scopesIn(data),
                                    disabled,
                                  }),
                                "The program is saved.",
                              ),
                            children: (errors) => (
                              <>
                                <TextField
                                  name="name"
                                  label="Name"
                                  defaultValue={name}
                                  required
                                  maxLength={120}
                                  error={errors.name}
                                />
                                <ScopeFields chosen={scopes} error={errors.scopes} />
                              </>
                            ),
                          },
                        },
                        {
                          label: "Make a new secret",
                          icon: KeyRound,
                          dialog: {
                            title: `New secret for ${name}`,
                            description: "The old one stops working at once.",
                            submit: "Make a new secret",
                            danger: true,
                            onSend: async () =>
                              setMade(await actAsync(() => api.post(`${path}/secret`))),
                          },
                        },
                        {
                          label: disabled ? "Enable" : "Disable",
                          icon: disabled ? CircleCheck : Ban,
                          onSelect: () =>
                            act(
                              () => api.patch(path, { name, scopes, disabled: !disabled }),
                              disabled ? `${name} can use the API again.` : `${name} is shut out.`,
                            ),
                        },
                        {
                          label: "Delete",
                          icon: Trash2,
                          danger: true,
                          dialog: {
                            title: `Delete ${name}`,
                            description: "It can't use the API any more.",
                            submit: "Delete program",
                            danger: true,
                            onSend: () => actAsync(() => api.delete(path), `${name} was deleted.`),
                          },
                        },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          )
        }
      </Loaded>
      <Dialog
        title="Copy the secret now"
        description={`${made?.account.name ?? "The program"} signs its requests with it. It isn't shown again.`}
        open={made !== null}
        onOpenChange={(open) => !open && setMade(null)}
      >
        <p className="rounded-md bg-page p-3 font-mono text-sm break-all select-all">
          {made?.secret}
        </p>
        <div className="mt-5 flex justify-end">
          <Button
            look="primary"
            icon={Copy}
            onClick={() => copy(made!.secret, "The secret is copied.")}
          >
            Copy secret
          </Button>
        </div>
      </Dialog>
    </>
  );
}
