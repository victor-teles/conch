import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import { ConnectionsProvider } from "@/components/launcher/connections/connections-provider";

// Setup runs once per install; the launcher shouldn't load it.
const WelcomeView = lazy(async () => {
  const module = await import("@/components/welcome/welcome-view");
  return { default: module.WelcomeView };
});

export const Route = createFileRoute("/welcome/$id")({
  component: WelcomeRoute,
});

function WelcomeRoute() {
  return (
    <ConnectionsProvider>
      <Suspense fallback={null}>
        <WelcomeView />
      </Suspense>
    </ConnectionsProvider>
  );
}
