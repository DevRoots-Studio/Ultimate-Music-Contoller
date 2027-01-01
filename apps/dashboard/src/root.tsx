import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { ApiError } from "./lib/api";
import "./styles.css";
import { ToastProvider } from "./ui/toast";

/** Shows the dashboard. `inRouter` says where the address of the open page is kept. */
export function start(inRouter: (app: ReactNode) => ReactNode) {
  const client: QueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        // Asking again doesn't change a refusal.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });

  // A session that ended somewhere else leads back to the sign-in page.
  client.getQueryCache().subscribe(({ query }) => {
    const { error } = query.state;
    if (error instanceof ApiError && error.status === 401) client.setQueryData(["me"], null);
  });

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <ToastProvider>{inRouter(<App />)}</ToastProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}
