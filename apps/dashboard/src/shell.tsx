import type { Me } from "@umc/api/contract";
import {
  Activity,
  ChartNoAxesColumn,
  CreditCard,
  KeyRound,
  LibraryBig,
  type LucideIcon,
  Menu,
  Music2,
  Settings,
  Ticket,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { Dialog } from "radix-ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Avatar, cn, IconButton } from "./ui/basics";
import { Logo } from "./ui/Logo";

type Item = [to: string, label: string, icon: LucideIcon];

const PERSONAL: Item[] = [
  ["/", "My bots", Music2],
  ["/redeem", "Redeem a code", Ticket],
];
const SYSTEM: Item[] = [
  ["/system", "Overview", ChartNoAxesColumn],
  ["/system/subscriptions", "Subscriptions", LibraryBig],
  ["/system/tokens", "Tokens", KeyRound],
  ["/system/codes", "Codes", CreditCard],
  ["/system/activity", "Activity", Activity],
  ["/system/people", "People", Users],
  ["/system/settings", "Settings", Settings],
];

const Brand = () => (
  <Link to="/" className="flex items-center gap-3 rounded-md font-semibold tracking-tight">
    <Logo className="size-9" />
    <span className="leading-tight">
      Ultimate Music
      <br />
      Controller
    </span>
  </Link>
);

function Navigation({ me }: { me: Me }) {
  const list = (items: Item[]) =>
    items.map(([to, label, Icon]) => (
      <li key={to}>
        <NavLink
          to={to}
          end={to === "/" || to === "/system"}
          className={({ isActive }) =>
            cn(
              "flex min-h-10 items-center gap-3 rounded-md px-3 text-muted transition-colors hover:bg-raised hover:text-text",
              isActive && "bg-raised font-medium text-text [&>svg]:text-brand",
            )
          }
        >
          <Icon className="size-[18px]" aria-hidden />
          {label}
        </NavLink>
      </li>
    ));
  return (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-6">
      <ul className="space-y-1">{list(PERSONAL)}</ul>
      {me.isSystemOwner && (
        <div>
          <h2 className="mb-2 px-3 text-sm text-muted">For system owners</h2>
          <ul className="space-y-1">{list(SYSTEM)}</ul>
        </div>
      )}
      <ul className="mt-auto">
        <li>
          <NavLink
            to="/account"
            className={({ isActive }) =>
              cn("flex items-center gap-3 rounded-md p-2 hover:bg-raised", isActive && "bg-raised")
            }
          >
            <Avatar url={me.avatarUrl} name={me.name} className="size-9" />
            <span className="min-w-0 truncate">{me.name}</span>
            <UserRound className="ms-auto size-[18px] shrink-0 text-muted" aria-hidden />
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}

export function Shell({ me, children }: { me: Me; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const before = useRef(pathname);

  // A new page starts at its top, and the keyboard and screen readers go there too.
  useEffect(() => {
    if (before.current === pathname) return;
    const isSamePage = before.current.split("/")[2] === pathname.split("/")[2];
    before.current = pathname;
    if (isSamePage) return;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        Skip to the content
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-7 overflow-y-auto border-e border-line bg-panel p-4 lg:flex">
        <div className="px-1 pt-1">
          <Brand />
        </div>
        <Navigation me={me} />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-panel px-4 py-2.5 lg:hidden">
        <Brand />
        <Dialog.Root open={isOpen} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <IconButton icon={Menu} label="Open the menu" className="text-text" />
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
            <Dialog.Content
              aria-describedby={undefined}
              onClick={(event) => (event.target as HTMLElement).closest("a") && setOpen(false)}
              className="appear fixed inset-y-0 end-0 z-50 flex w-72 max-w-[86vw] flex-col gap-6 overflow-y-auto border-s border-line bg-panel p-4"
            >
              <div className="flex items-center justify-between ps-3">
                <Dialog.Title className="font-semibold">Menu</Dialog.Title>
                <Dialog.Close asChild>
                  <IconButton icon={X} label="Close the menu" />
                </Dialog.Close>
              </div>
              <Navigation me={me} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>

      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl px-4 py-6 outline-none sm:px-6 lg:px-10 lg:py-9"
      >
        {children}
      </main>
    </div>
  );
}
