import {
  RouterProvider,
  createHashHistory,
  createRouter,
} from "@tanstack/react-router";
import ReactDOM from "react-dom/client";

import { CrashView } from "./components/crash/crash-view";
import Loader from "./components/loader";
import { guardBrowserShortcuts } from "./lib/browser-shortcuts";
import { isElectrobunHost } from "./lib/ipc";
import { getPlatform, isMac, readPlatform, setPlatform } from "./lib/platform";
import { reportError, reportWindowErrors } from "./lib/report-error";
import { initTheme } from "./lib/theme/theme-store";
import { routeTree } from "./routeTree.gen";

// oxlint-disable-next-line jest/require-hook -- the first render already names keys
setPlatform(
  readPlatform({
    isDesktopApp: isElectrobunHost(),
    isDev: import.meta.env.DEV,
    search: window.location.search,
    userAgent: navigator.userAgent,
  })
);
if (isMac()) {
  document.documentElement.dataset.platform = "macos";
} else {
  document.documentElement.dataset.platform = getPlatform();
  guardBrowserShortcuts(window);
}

// oxlint-disable-next-line jest/require-hook -- applies the cached theme before the first paint
initTheme();
// oxlint-disable-next-line jest/require-hook -- listens before the first render can fail
reportWindowErrors(window, reportError);

const router = createRouter({
  context: {},
  defaultErrorComponent: () => <CrashView />,
  defaultOnCatch: reportError,
  defaultPendingComponent: () => <Loader />,
  defaultPreload: "intent",
  // Packaged builds load views://mainview/index.html, whose pathname matches no route.
  history: createHashHistory(),
  routeTree,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.querySelector("#app");

if (!rootElement) {
  throw new Error("Root element not found");
}

if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<RouterProvider router={router} />);
}
