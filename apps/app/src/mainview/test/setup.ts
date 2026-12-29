import type * as ElectrobunView from "electrobun/view";

import { afterEach, vi } from "vitest";

import { setPlatform } from "@/lib/platform";

import {
  ipcHandlerRegistry,
  ipcMessageHandlers,
  resetIpcHandlers,
} from "./ipc-handler-registry";

const noopStub = () => {
  /* no-op */
};

const idlePromise = Promise.withResolvers<unknown>().promise;

if (typeof window !== "undefined") {
  (
    window as Window & { __electrobunWebviewId?: number }
  ).__electrobunWebviewId = 0;
}

const dispatchToRegistry =
  (method: string) =>
  (payload?: Record<string, unknown>): Promise<unknown> => {
    const handler = ipcHandlerRegistry[method];
    if (!handler) {
      if (method === "rendererReady") {
        return idlePromise;
      }
      return Promise.reject(
        new Error(
          `Unexpected RPC command: ${method}. Register it via mockIpc().`
        )
      );
    }
    return Promise.resolve(handler(payload ?? {}));
  };

vi.mock<typeof ElectrobunView>(import("electrobun/view"), () => {
  class Electroview {
    rpc = {
      request: new Proxy({} as Record<string, unknown>, {
        get: (_target, prop: string) => dispatchToRegistry(prop),
      }),
      send: new Proxy({} as Record<string, unknown>, {
        get: () => noopStub,
      }),
    };
    static defineRPC<T>(config: T): T {
      const handlers = (
        config as { handlers?: { messages?: Record<string, never> } }
      ).handlers?.messages;
      ipcMessageHandlers.current = handlers ?? {};
      return config;
    }
  }
  return { Electroview } as unknown as typeof ElectrobunView;
});

// CI runs on Linux; tests that need another platform set it themselves.
// oxlint-disable-next-line jest/require-hook -- vitest setup file
setPlatform("mac");

// oxlint-disable-next-line jest/require-top-level-describe
afterEach(() => {
  setPlatform("mac");
  resetIpcHandlers();
  if (typeof localStorage !== "undefined") {
    localStorage.clear();
  }
});
