import type { LoginItemStatus } from "@conch/rpc";

import { isAiConfigured } from "@conch/rpc";
import { useCallback, useMemo, useReducer, useState } from "react";

import type { DatabaseConnection } from "@/lib/connections";
import type { WelcomeTryView } from "@/lib/ipc";

import { useConnections } from "@/components/launcher/connections/connections-provider";
import { useAiSettingsForm } from "@/components/launcher/views/settings/use-ai-settings-form";
import {
  isRegistered,
  useLoginItem,
} from "@/components/login-item/use-login-item";
import { getErrorMessage } from "@/lib/error-message";
import { finishOnboarding, setLoginItem } from "@/lib/ipc";

import type { ConnectedDatabase } from "./welcome-flow";

import {
  INITIAL_WELCOME_STATE,
  primaryActionOf,
  skipLabelOf,
  welcomeReducer,
} from "./welcome-flow";

type FinishState =
  | { status: "idle" }
  | { status: "finishing" }
  | { status: "failed"; message: string };

const asConnected = (
  connection: DatabaseConnection | null
): ConnectedDatabase | null =>
  connection
    ? {
        database: connection.database,
        id: connection.id,
        latencyMs: null,
        name: connection.name,
        type: connection.type,
      }
    : null;

// Applied on the way out, so turning it off and on again changes nothing.
const applyLoginItem = async (
  current: LoginItemStatus | null,
  wanted: boolean
) => {
  if (current === null || current === "unavailable") {
    return;
  }
  if (isRegistered(current) === wanted) {
    return;
  }
  try {
    await setLoginItem(wanted);
  } catch (error) {
    console.error("[welcome] could not change the login item", error);
  }
};

export const useWelcomeFlow = () => {
  const [state, dispatch] = useReducer(welcomeReducer, INITIAL_WELCOME_STATE);
  const [finishState, setFinishState] = useState<FinishState>({
    status: "idle",
  });
  const ai = useAiSettingsForm();
  const { activeConnection } = useConnections();
  const { setting: loginSetting } = useLoginItem();
  const [openAtLogin, setOpenAtLogin] = useState(true);
  const loginStatus =
    loginSetting.status === "ready" ? loginSetting.item : null;

  // The active connection is the truth: a failed connect never becomes it.
  // Someone reopening setup may already have one, with no latency measured.
  const connection =
    state.connected && state.connected.id === activeConnection?.id
      ? state.connected
      : asConnected(activeConnection);
  const aiReady = isAiConfigured(ai.state.saved);
  const readiness = { aiReady, connected: connection !== null };
  const primary = primaryActionOf(state.step, readiness);
  const skipLabel = skipLabelOf(state.step, readiness);
  const outcome = state.skipped ? "skipped" : "finished";

  const finish = useCallback(
    async (tryView: WelcomeTryView) => {
      setFinishState({ status: "finishing" });
      await applyLoginItem(loginStatus, openAtLogin);
      try {
        await finishOnboarding({ outcome, tryView });
      } catch (error) {
        setFinishState({
          message: getErrorMessage(error, "Setup could not finish."),
          status: "failed",
        });
      }
    },
    [loginStatus, openAtLogin, outcome]
  );

  const connectionId = connection?.id ?? null;
  const handleTryPrompt = useCallback(
    (prompt: string) =>
      finish({ connection: connectionId, kind: "ask-draft", prompt }),
    [connectionId, finish]
  );

  const handlePrimary = useCallback(() => {
    if (!primary.enabled || finishState.status === "finishing") {
      return;
    }
    if (primary.kind === "finish") {
      finish("root");
      return;
    }
    dispatch({ type: "next" });
  }, [finish, finishState.status, primary.enabled, primary.kind]);

  const controls = useMemo(
    () => ({
      handleBack: () => dispatch({ type: "back" }),
      handleConnected: (database: ConnectedDatabase) =>
        dispatch({ database, type: "connected" }),
      handleSkip: () => dispatch({ type: "skip" }),
    }),
    []
  );

  return {
    ...controls,
    ai,
    aiReady,
    connection,
    direction: state.direction,
    finish,
    finishState,
    handlePrimary,
    handleTryPrompt,
    loginItem: {
      onChange: setOpenAtLogin,
      status: loginStatus,
      wanted: openAtLogin,
    },
    primary,
    skipLabel,
    step: state.step,
  };
};

export type WelcomeFlow = ReturnType<typeof useWelcomeFlow>;
