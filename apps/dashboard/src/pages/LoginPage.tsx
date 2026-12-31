import { useSearchParams } from "react-router";
import { loginUrl } from "../lib/api";
import { Logo } from "../ui/Logo";

export function LoginPage({ page }: { page: string }) {
  const [query] = useSearchParams();
  const error = query.get("error");
  return (
    <main className="grid min-h-dvh place-items-center overflow-hidden px-5 py-10">
      <title>Sign in · Ultimate Music Controller</title>
      <div className="relative w-full max-w-sm">
        <Logo className="mb-8 size-20" />
        <h1 className="text-3xl font-semibold tracking-tight">Your music bots, from one page</h1>
        <p className="mt-3 text-muted">
          Sign in with Discord to see your subscriptions, play music and change how your bots look.
        </p>
        {error && (
          <p role="alert" className="mt-5 rounded-md border border-bad/50 px-4 py-3 text-bad">
            {error}
          </p>
        )}
        <a
          href={loginUrl(page)}
          className="mt-7 flex min-h-12 items-center justify-center rounded-md bg-accent px-5 font-medium text-on-accent hover:brightness-110"
        >
          Sign in with Discord
        </a>
        <p className="mt-4 text-sm text-muted">
          We only ask Discord for your name, picture and ID. We can't read your messages.
        </p>
      </div>
    </main>
  );
}
