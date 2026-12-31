import type { Me } from "@umc/api/contract";
import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { useLiveUpdates, useMe } from "./lib/data";
import { AccountPage } from "./pages/AccountPage";
import { BotPage } from "./pages/bot/BotPage";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { NotFound } from "./pages/NotFound";
import { RedeemPage } from "./pages/RedeemPage";
import { SubscriptionPage } from "./pages/subscription/SubscriptionPage";
import { Shell } from "./shell";
import { Loaded } from "./ui/basics";

// Customers never need these, so they aren't part of the first download.
const Admin = lazy(() => import("./pages/admin"));

export function App() {
  const me = useMe();
  return (
    <Loaded query={{ ...me, data: me.data === undefined ? undefined : { me: me.data } }}>
      {({ me }) => (me ? <SignedIn me={me} /> : <SignedOut />)}
    </Loaded>
  );
}

function SignedOut() {
  const { pathname, search } = useLocation();
  return <LoginPage page={pathname === "/login" ? "/" : pathname + search} />;
}

function SignedIn({ me }: { me: Me }) {
  useLiveUpdates();
  return (
    <Shell me={me}>
      <Suspense fallback={null}>
        <Routes>
          <Route index element={<HomePage me={me} />} />
          <Route path="login" element={<Navigate to="/" replace />} />
          <Route path="subscriptions/:id/:tab?" element={<SubscriptionPage me={me} />} />
          <Route path="bots/:id/:tab?" element={<BotPage me={me} />} />
          <Route path="redeem" element={<RedeemPage />} />
          <Route path="account" element={<AccountPage me={me} />} />
          {me.isSystemOwner && <Route path="system/*" element={<Admin />} />}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}
