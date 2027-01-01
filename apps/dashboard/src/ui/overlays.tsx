import { type LucideIcon, X } from "lucide-react";
import { Dialog as Radix, DropdownMenu } from "radix-ui";
import { type ReactNode, useState } from "react";
import { Button, cn, IconButton } from "./basics";
import { Check, Form } from "./forms";

export function Dialog({
  title,
  description,
  trigger,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  description?: ReactNode;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Radix.Trigger asChild>{trigger}</Radix.Trigger>}
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-40 bg-black/65" />
        <Radix.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className="appear fixed inset-x-3 top-[max(1rem,8dvh)] z-50 mx-auto max-h-[84dvh] max-w-lg overflow-y-auto overscroll-contain rounded-lg border border-line bg-panel p-6 shadow-2xl"
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <Radix.Title className="text-xl font-semibold tracking-tight">{title}</Radix.Title>
              {description && (
                <Radix.Description asChild>
                  <div className="mt-1.5 text-muted">{description}</div>
                </Radix.Description>
              )}
            </div>
            <Radix.Close asChild>
              <IconButton icon={X} label="Close" className="-me-2 -mt-2" />
            </Radix.Close>
          </div>
          {children}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

interface FormDialogProps {
  title: string;
  description?: ReactNode;
  submit: string;
  danger?: boolean;
  /** A box that has to be ticked, for what can't be undone. */
  confirm?: string;
  onSend: (data: FormData) => Promise<unknown>;
  children?: (errors: Record<string, string>) => ReactNode;
}

/** A dialog with a form. It closes when the form was accepted. */
export function FormDialog({
  trigger,
  open: givenOpen,
  onOpenChange,
  ...form
}: FormDialogProps & {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = givenOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const { title, description, submit, danger, confirm, onSend, children } = form;
  return (
    <Dialog
      title={title}
      description={description}
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
    >
      <Form
        isDialog
        submit={submit}
        danger={danger}
        secondary={
          <Button look="ghost" onClick={() => setOpen(false)}>
            Keep it as it is
          </Button>
        }
        onSend={async (data) => {
          await onSend(data);
          setOpen(false);
        }}
      >
        {(errors) => (
          <>
            {children?.(errors)}
            {confirm && <Check label={confirm} required />}
          </>
        )}
      </Form>
    </Dialog>
  );
}

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  onSelect?: () => void;
  /** Opens this instead of doing something at once. */
  dialog?: FormDialogProps;
}

/** A menu of actions. Dialogs of its items live outside it, because the menu closes first. */
export function ActionMenu({
  trigger,
  items,
}: {
  trigger: ReactNode;
  items: (MenuItem | false | null)[];
}) {
  const [opened, setOpened] = useState<MenuItem | null>(null);
  const shown = items.filter((item): item is MenuItem => Boolean(item));
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            collisionPadding={12}
            className="appear z-50 min-w-56 rounded-lg border border-line bg-raised p-1.5 shadow-2xl"
          >
            {shown.map((item) => (
              <DropdownMenu.Item
                key={item.label}
                disabled={item.disabled}
                onSelect={() => (item.dialog ? setOpened(item) : item.onSelect?.())}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-md px-3 outline-none data-disabled:opacity-45 data-highlighted:bg-line",
                  item.danger && "text-bad",
                )}
              >
                <item.icon className="size-[18px] shrink-0" aria-hidden />
                {item.label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {opened?.dialog && (
        <FormDialog {...opened.dialog} open onOpenChange={(open) => !open && setOpened(null)} />
      )}
    </>
  );
}
