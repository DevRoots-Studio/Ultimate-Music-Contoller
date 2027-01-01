import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { ApiError, messageOf } from "../lib/api";
import { Button, cn } from "./basics";

const control =
  "w-full rounded-md border border-edge bg-page px-3 min-h-10 text-text placeholder:text-muted aria-invalid:border-bad disabled:opacity-50";

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
}

function Field({
  label,
  hint,
  error,
  children,
}: FieldProps & {
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: true;
  }) => ReactNode;
}) {
  const id = useId();
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children({
        id,
        ...(about ? { "aria-describedby": about } : {}),
        ...(error ? { "aria-invalid": true as const } : {}),
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

export const TextField = ({
  label,
  hint,
  error,
  className,
  ...rest
}: ComponentProps<"input"> & FieldProps) => (
  <Field label={label} hint={hint} error={error}>
    {(field) => (
      <input className={cn(control, className)} autoComplete="off" {...rest} {...field} />
    )}
  </Field>
);

export const TextArea = ({
  label,
  hint,
  error,
  ...rest
}: ComponentProps<"textarea"> & FieldProps) => (
  <Field label={label} hint={hint} error={error}>
    {(field) => <textarea className={cn(control, "py-2")} rows={4} {...rest} {...field} />}
  </Field>
);

export const SelectField = ({
  label,
  hint,
  error,
  children,
  ...rest
}: ComponentProps<"select"> & FieldProps) => (
  <Field label={label} hint={hint} error={error}>
    {(field) => (
      <select className={control} {...rest} {...field}>
        {children}
      </select>
    )}
  </Field>
);

export function Check({
  label,
  hint,
  ...rest
}: Omit<ComponentProps<"input">, "type"> & { label: string; hint?: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 accent-accent"
          aria-describedby={hint ? id : undefined}
          {...rest}
        />
        <span>{label}</span>
      </label>
      {hint && (
        <p id={id} className="ms-8 text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export const Fieldset = ({ legend, children }: { legend: string; children: ReactNode }) => (
  <fieldset className="space-y-3">
    <legend className="mb-2 font-medium">{legend}</legend>
    {children}
  </fieldset>
);

/** Text without spaces around it, and null instead of nothing. */
export const read = (data: FormData, name: string) => String(data.get(name) ?? "").trim() || null;

/**
 * A form that sends itself, says what is wrong next to the field and stays filled in when something
 * fails.
 */
export function Form({
  onSend,
  submit,
  danger = false,
  secondary,
  children,
  className,
  isDialog = false,
}: {
  onSend: (data: FormData) => Promise<unknown>;
  submit: string;
  danger?: boolean;
  secondary?: ReactNode;
  children: (errors: Record<string, string>) => ReactNode;
  className?: string;
  /** Dialogs have their buttons at the end. Elsewhere they stay near the fields. */
  isDialog?: boolean;
}) {
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; fields: Record<string, string> } | null>(null);
  return (
    <form
      noValidate={false}
      className={cn("space-y-5", className)}
      onSubmit={async (event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setBusy(true);
        setError(null);
        try {
          await onSend(data);
        } catch (reason) {
          const fields = reason instanceof ApiError ? reason.fields : {};
          setError({ text: messageOf(reason), fields });
        } finally {
          setBusy(false);
        }
      }}
    >
      {children(error?.fields ?? {})}
      {error && (
        <p role="alert" className="text-bad">
          {error.text}
        </p>
      )}
      <div className={cn("flex flex-wrap gap-2", isDialog && "flex-row-reverse")}>
        <Button type="submit" look={danger ? "danger" : "primary"} busy={isBusy}>
          {submit}
        </Button>
        {secondary}
      </div>
    </form>
  );
}
