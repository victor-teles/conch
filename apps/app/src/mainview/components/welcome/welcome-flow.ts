import type { DatabaseType } from "@/lib/connections";

export const WELCOME_STEPS = [
  "welcome",
  "hotkey",
  "connect",
  "ai",
  "ready",
] as const;

export type WelcomeStepId = (typeof WELCOME_STEPS)[number];

export interface ConnectedDatabase {
  id: string;
  name: string;
  type: DatabaseType;
  database: string;
  // null for a connection that was already active before this window opened.
  latencyMs: number | null;
}

export interface WelcomeState {
  step: WelcomeStepId;
  direction: 1 | -1;
  connected: ConnectedDatabase | null;
  skipped: boolean;
}

export type WelcomeAction =
  | { type: "next" }
  | { type: "back" }
  | { type: "skip" }
  | { type: "connected"; database: ConnectedDatabase };

export const INITIAL_WELCOME_STATE: WelcomeState = {
  connected: null,
  direction: 1,
  skipped: false,
  step: "welcome",
};

export const stepIndex = (step: WelcomeStepId): number =>
  WELCOME_STEPS.indexOf(step);

const stepAt = (index: number): WelcomeStepId =>
  WELCOME_STEPS[Math.min(Math.max(index, 0), WELCOME_STEPS.length - 1)] ??
  "welcome";

const SKIPPABLE = new Set<WelcomeStepId>(["connect", "ai"]);

export const welcomeReducer = (
  state: WelcomeState,
  action: WelcomeAction
): WelcomeState => {
  switch (action.type) {
    case "next": {
      return {
        ...state,
        direction: 1,
        step: stepAt(stepIndex(state.step) + 1),
      };
    }
    case "back": {
      return {
        ...state,
        direction: -1,
        step: stepAt(stepIndex(state.step) - 1),
      };
    }
    case "skip": {
      if (!SKIPPABLE.has(state.step)) {
        return state;
      }
      return {
        ...state,
        direction: 1,
        skipped: true,
        step: stepAt(stepIndex(state.step) + 1),
      };
    }
    case "connected": {
      return { ...state, connected: action.database };
    }
    default: {
      return state;
    }
  }
};

export interface StepReadiness {
  connected: boolean;
  aiReady: boolean;
}

export interface PrimaryAction {
  label: string;
  kind: "next" | "finish";
  enabled: boolean;
}

export const primaryActionOf = (
  step: WelcomeStepId,
  { connected, aiReady }: StepReadiness
): PrimaryAction => {
  switch (step) {
    case "welcome": {
      return { enabled: true, kind: "next", label: "Get Started" };
    }
    case "connect": {
      return { enabled: connected, kind: "next", label: "Continue" };
    }
    case "ai": {
      return { enabled: aiReady, kind: "next", label: "Continue" };
    }
    case "ready": {
      return { enabled: true, kind: "finish", label: "Open Conch" };
    }
    default: {
      return { enabled: true, kind: "next", label: "Continue" };
    }
  }
};

// A step that is already satisfied has nothing left to skip.
export const skipLabelOf = (
  step: WelcomeStepId,
  { connected, aiReady }: StepReadiness
): string | null => {
  if (step === "connect" && !connected) {
    return "Skip for now";
  }
  if (step === "ai" && !aiReady) {
    return "Skip";
  }
  return null;
};
