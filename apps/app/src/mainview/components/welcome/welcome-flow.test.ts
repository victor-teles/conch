import { describe, expect, it } from "vitest";

import type { WelcomeAction, WelcomeState } from "./welcome-flow";

import {
  INITIAL_WELCOME_STATE,
  primaryActionOf,
  skipLabelOf,
  welcomeReducer,
} from "./welcome-flow";

const run = (...actions: WelcomeAction[]): WelcomeState => {
  let state = INITIAL_WELCOME_STATE;
  for (const action of actions) {
    state = welcomeReducer(state, action);
  }
  return state;
};

const NEXT = { type: "next" } as const;
const BACK = { type: "back" } as const;
const SKIP = { type: "skip" } as const;

describe("welcomeReducer", () => {
  it("walks forward through every step and stops at the last", () => {
    expect(run(NEXT).step).toBe("hotkey");
    expect(run(NEXT, NEXT).step).toBe("connect");
    expect(run(NEXT, NEXT, NEXT).step).toBe("ai");
    expect(run(NEXT, NEXT, NEXT, NEXT).step).toBe("ready");
    expect(run(NEXT, NEXT, NEXT, NEXT, NEXT).step).toBe("ready");
  });

  it("goes back with the direction reversed and never before the first", () => {
    const back = run(NEXT, NEXT, BACK);
    expect(back).toMatchObject({ direction: -1, step: "hotkey" });
    expect(run(BACK).step).toBe("welcome");
    expect(run(BACK, NEXT).direction).toBe(1);
  });

  it("skips only the connect and AI steps, and remembers it", () => {
    expect(run(SKIP)).toStrictEqual(INITIAL_WELCOME_STATE);
    expect(run(NEXT, SKIP).step).toBe("hotkey");
    const skippedConnect = run(NEXT, NEXT, SKIP);
    expect(skippedConnect).toMatchObject({ skipped: true, step: "ai" });
    expect(welcomeReducer(skippedConnect, SKIP).step).toBe("ready");
  });

  it("records the connected database without moving", () => {
    const database = {
      database: "app",
      id: "c1",
      latencyMs: 12,
      name: "Production",
      type: "postgresql",
    } as const;
    const state = run(NEXT, NEXT, { database, type: "connected" });
    expect(state).toMatchObject({ connected: database, step: "connect" });
  });
});

describe("primaryActionOf", () => {
  const none = { aiReady: false, connected: false };

  it("labels each step's primary button", () => {
    expect(primaryActionOf("welcome", none)).toStrictEqual({
      enabled: true,
      kind: "next",
      label: "Get Started",
    });
    expect(primaryActionOf("hotkey", none).label).toBe("Continue");
    expect(primaryActionOf("ready", none)).toStrictEqual({
      enabled: true,
      kind: "finish",
      label: "Open Conch",
    });
  });

  it("keeps Continue off on Connect until a database is connected", () => {
    expect(primaryActionOf("connect", none).enabled).toBeFalsy();
    expect(
      primaryActionOf("connect", { ...none, connected: true }).enabled
    ).toBeTruthy();
  });

  it("keeps Continue off on AI until a provider is saved", () => {
    expect(primaryActionOf("ai", none).enabled).toBeFalsy();
    expect(
      primaryActionOf("ai", { ...none, aiReady: true }).enabled
    ).toBeTruthy();
  });
});

describe("skipLabelOf", () => {
  it("offers a skip only while the step is unfinished", () => {
    const none = { aiReady: false, connected: false };
    const done = { aiReady: true, connected: true };
    expect(skipLabelOf("connect", none)).toBe("Skip for now");
    expect(skipLabelOf("ai", none)).toBe("Skip");
    expect(skipLabelOf("connect", done)).toBeNull();
    expect(skipLabelOf("ai", done)).toBeNull();
    expect(skipLabelOf("hotkey", none)).toBeNull();
  });
});
