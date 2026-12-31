import { Route, Routes } from "react-router";
import { NotFound } from "../NotFound";
import { ActivityPage } from "./ActivityPage";
import { CodesPage } from "./CodesPage";
import { OverviewPage } from "./OverviewPage";
import { PeoplePage } from "./PeoplePage";
import { SettingsPage } from "./SettingsPage";
import { SubscriptionsPage } from "./SubscriptionsPage";
import { TokensPage } from "./TokensPage";

/** Everything only system owners see. */
export default function Admin() {
  return (
    <Routes>
      <Route index element={<OverviewPage />} />
      <Route path="subscriptions" element={<SubscriptionsPage />} />
      <Route path="tokens" element={<TokensPage />} />
      <Route path="codes" element={<CodesPage />} />
      <Route path="activity" element={<ActivityPage />} />
      <Route path="people" element={<PeoplePage />} />
      <Route path="settings/:tab?" element={<SettingsPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
