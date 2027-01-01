import type { License } from "@umc/api/contract";
import { Ban, Copy, Ellipsis, Plus, Ticket, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../../lib/api";
import { useAct, useLicenses, useLicenseUses } from "../../lib/data";
import { count, formatDay, formatMoment } from "../../lib/format";
import {
  Button,
  Empty,
  IconButton,
  Loaded,
  PageHead,
  Panel,
  State,
  type Tone,
} from "../../ui/basics";
import { read, TextField } from "../../ui/forms";
import { ActionMenu, Dialog, FormDialog } from "../../ui/overlays";
import { useToast } from "../../ui/toast";
import { PersonName } from "./PersonName";

const STATES: Record<License["status"], [Tone, string]> = {
  active: ["good", "Can be redeemed"],
  used: ["info", "Used up"],
  expired: ["off", "Too old"],
  disabled: ["off", "Disabled"],
};

export function useCopy() {
  const say = useToast();
  return async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say("success", done);
    } catch {
      say("error", "Your browser didn't allow copying. Select the text and copy it yourself.");
    }
  };
}

export function CodesPage() {
  const query = useLicenses();
  const { actAsync } = useAct();
  const copy = useCopy();
  return (
    <>
      <PageHead
        title="Codes"
        actions={
          <FormDialog
            title="New code"
            submit="Create code"
            trigger={
              <Button look="primary" icon={Plus}>
                New code
              </Button>
            }
            onSend={async (data) => {
              const license = await actAsync(() =>
                api.post<License>("/licenses", {
                  duration: read(data, "duration"),
                  bots: Number(data.get("bots")),
                  uses: Number(data.get("uses")),
                  validFor: read(data, "validFor"),
                  note: read(data, "note"),
                }),
              );
              await copy(license.code, `${license.code} is ready and copied.`);
            }}
          >
            {(errors) => (
              <>
                <div className="grid gap-5 sm:grid-cols-3">
                  <TextField
                    name="duration"
                    label="Time"
                    defaultValue="1mo"
                    required
                    maxLength={10}
                    hint="Like 7d, 1mo or 1y."
                    error={errors.duration}
                  />
                  <TextField
                    name="bots"
                    label="Bots"
                    type="number"
                    min={1}
                    max={100}
                    defaultValue={1}
                    required
                    error={errors.bots}
                  />
                  <TextField
                    name="uses"
                    label="Uses"
                    type="number"
                    min={1}
                    max={10000}
                    defaultValue={1}
                    required
                    hint="How many times."
                    error={errors.uses}
                  />
                </div>
                <TextField
                  name="validFor"
                  label="Must be redeemed within"
                  maxLength={10}
                  placeholder="30d"
                  hint="Empty means that it never gets too old."
                  error={errors.validFor}
                />
                <TextField
                  name="note"
                  label="Note"
                  maxLength={200}
                  hint="Only system owners see it."
                  error={errors.note}
                />
              </>
            )}
          </FormDialog>
        }
      >
        Whoever has a code can start a subscription with it or make one longer.
      </PageHead>
      <Loaded query={query}>
        {(items) =>
          items.length === 0 ? (
            <Panel>
              <Empty icon={Ticket} title="No codes yet" />
            </Panel>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
              {items.map((license) => (
                <Row key={license.code} license={license} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}

function Row({ license }: { license: License }) {
  const { act, actAsync } = useAct();
  const copy = useCopy();
  const [isOpen, setOpen] = useState(false);
  const { code, status, usedCount, maxUses, expiresAt, note } = license;
  const [tone, label] = STATES[status];
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <p className="font-medium break-all">{code}</p>
        <p className="text-muted">
          {count(license.maxBotsPerUse, "bot")} for {license.durationText}
          {note && `, ${note}`}
        </p>
      </div>
      <div className="col-start-1 sm:col-start-auto">
        <State tone={tone}>{label}</State>
        <p className="text-sm text-muted">
          {maxUses === 1
            ? usedCount
              ? "Used once"
              : "Not used"
            : `Used ${usedCount} of ${maxUses} times`}
          {expiresAt && status === "active" && `, until ${formatDay(expiresAt)}`}
        </p>
      </div>
      <div className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto">
        <ActionMenu
          trigger={<IconButton icon={Ellipsis} label={`Actions for ${code}`} />}
          items={[
            {
              label: "Copy code",
              icon: Copy,
              onSelect: () => void copy(code, "The code is copied."),
            },
            usedCount > 0 && { label: "Who used it", icon: Users, onSelect: () => setOpen(true) },
            status === "active" && {
              label: "Disable",
              icon: Ban,
              onSelect: () =>
                act(() => api.post(`/licenses/${code}/disable`), "The code is disabled."),
            },
            usedCount === 0 && {
              label: "Delete",
              icon: Trash2,
              danger: true,
              dialog: {
                title: `Delete ${code}`,
                description: "Nobody has used it yet.",
                submit: "Delete code",
                danger: true,
                onSend: () =>
                  actAsync(() => api.delete(`/licenses/${code}`), "The code was deleted."),
              },
            },
          ]}
        />
      </div>
      <Dialog
        title={code}
        description="Who has used this code"
        open={isOpen}
        onOpenChange={setOpen}
      >
        <Uses code={code} />
      </Dialog>
    </li>
  );
}

function Uses({ code }: { code: string }) {
  const query = useLicenseUses(code, true);
  return (
    <Loaded query={query}>
      {(uses) => (
        <ul className="divide-y divide-line">
          {uses.map((use) => (
            <li key={use.id} className="flex flex-wrap justify-between gap-x-6 py-2.5">
              <span>
                <PersonName id={use.redeemedBy} />
                {use.beneficiaryId !== use.redeemedBy && (
                  <>
                    {" for "}
                    <PersonName id={use.beneficiaryId} />
                  </>
                )}
              </span>
              <span className="text-muted">
                {formatMoment(use.createdAt)}
                {use.subscriptionId && (
                  <Link
                    to={`/subscriptions/${use.subscriptionId}`}
                    className="ms-3 underline underline-offset-4"
                  >
                    Open
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}
