import { clsx, type ClassValue } from "clsx";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { twMerge } from "tailwind-merge";
import { messageOf } from "../lib/api";

export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes));

const LOOK = {
  primary: "bg-accent text-on-accent hover:brightness-110 font-medium",
  plain: "bg-raised text-text hover:bg-line",
  ghost: "text-muted hover:bg-raised hover:text-text",
  danger: "bg-bad-fill text-white hover:brightness-110 font-medium",
};

interface Look {
  look?: keyof typeof LOOK;
  icon?: LucideIcon;
}

const buttonClass = (look: keyof typeof LOOK, className?: string) =>
  cn(
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-3.5 text-center transition-[background-color,filter] disabled:opacity-45 disabled:hover:brightness-100",
    LOOK[look],
    className,
  );

export function Button({
  look = "plain",
  icon: Icon,
  busy = false,
  className,
  children,
  disabled,
  ...rest
}: ComponentProps<"button"> & Look & { busy?: boolean }) {
  const Shown = busy ? LoaderCircle : Icon;
  return (
    <button
      type="button"
      className={buttonClass(look, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {Shown && (
        <Shown className={cn("size-[18px] shrink-0", busy && "animate-spin")} aria-hidden />
      )}
      {children}
    </button>
  );
}

/** A button with only a symbol. The label is for screen readers and shows on hover. */
export function IconButton({
  icon: Icon,
  label,
  look = "ghost",
  className,
  busy,
  ...rest
}: Omit<ComponentProps<"button">, "children"> &
  Look & { icon: LucideIcon; label: string; busy?: boolean }) {
  const Shown = busy ? LoaderCircle : Icon;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={rest.disabled || busy}
      className={buttonClass(look, cn("size-10 min-h-0 shrink-0 px-0", className))}
      {...rest}
    >
      <Shown className={cn("size-[18px]", busy && "animate-spin")} aria-hidden />
    </button>
  );
}

export function ButtonLink({
  look = "plain",
  icon: Icon,
  className,
  children,
  ...rest
}: LinkProps & Look) {
  return (
    <Link className={buttonClass(look, className)} {...rest}>
      {Icon && <Icon className="size-[18px] shrink-0" aria-hidden />}
      {children}
    </Link>
  );
}

export function OutsideLink({
  look = "plain",
  icon: Icon,
  className,
  children,
  ...rest
}: ComponentProps<"a"> & Look) {
  return (
    <a className={buttonClass(look, className)} target="_blank" rel="noreferrer" {...rest}>
      {Icon && <Icon className="size-[18px] shrink-0" aria-hidden />}
      {children}
    </a>
  );
}

export const Panel = ({ className, ...rest }: ComponentProps<"section">) => (
  <section className={cn("rounded-lg border border-line bg-panel p-5", className)} {...rest} />
);

export function PageHead({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <title>{`${title} · Ultimate Music Controller`}</title>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{title}</h1>
        {children && <div className="mt-1 max-w-prose text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

const TONES = {
  good: "text-brand before:bg-brand",
  warn: "text-warn before:bg-warn",
  bad: "text-bad before:bg-bad",
  info: "text-info before:bg-info",
  off: "text-muted before:bg-edge",
};
export type Tone = keyof typeof TONES;

/** A state in words. The dot only repeats it in colour. */
export const State = ({ tone, children }: { tone: Tone; children: ReactNode }) => (
  <span
    className={cn(
      "inline-flex items-center gap-2 whitespace-nowrap before:size-2 before:shrink-0 before:rounded-full before:content-['']",
      TONES[tone],
    )}
  >
    {children}
  </span>
);

export function Avatar({
  url,
  name,
  className,
}: {
  url: string | null;
  name: string;
  className?: string;
}) {
  const box = cn("size-10 shrink-0 rounded-md bg-raised object-cover", className);
  return url ? (
    <img src={url} alt="" className={box} loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    <span aria-hidden className={cn(box, "grid place-items-center font-medium text-muted")}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export const SoundBars = ({ paused = false }: { paused?: boolean }) => (
  <span className="sound-bars" data-paused={paused || undefined} aria-hidden>
    <i />
    <i />
    <i />
    <i />
  </span>
);

export function Empty({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center">
      <Icon className="mb-3 size-8 text-edge" aria-hidden strokeWidth={1.5} />
      <p className="text-lg font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Waits for data, shows a problem with a way to try again, or shows the data. */
export function Loaded<T>({
  query,
  children,
}: {
  query: { data: T | undefined; error: Error | null; isFetching: boolean; refetch: () => unknown };
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (query.error) {
    return (
      <Panel role="alert" className="flex flex-wrap items-center justify-between gap-4">
        <p>{messageOf(query.error)}</p>
        <Button onClick={() => query.refetch()} busy={query.isFetching}>
          Try again
        </Button>
      </Panel>
    );
  }
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading</span>
      <div className="h-24 animate-pulse rounded-lg bg-panel" />
      <div className="h-24 animate-pulse rounded-lg bg-panel" />
    </div>
  );
}
