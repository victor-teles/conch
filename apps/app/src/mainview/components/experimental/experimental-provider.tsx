import type { ReactNode } from "react";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { getErrorMessage } from "@/lib/error-message";
import { getExperimental, setExperimental } from "@/lib/ipc";

export type ExperimentalState =
  | { status: "loading" }
  | {
      status: "ready";
      enabled: boolean;
      hasActivity: boolean;
      saving: boolean;
      error: string | null;
    }
  | { status: "error"; message: string };

interface ExperimentalContextValue {
  state: ExperimentalState;
  enabled: boolean;
  hasActivity: boolean;
  set: (enabled: boolean) => void;
  retry: () => void;
}

const LOADING: ExperimentalState = { status: "loading" };
const ignore = (): void => undefined;

// Only the launcher mounts the provider; anywhere else the features stay hidden.
const ExperimentalContext = createContext<ExperimentalContextValue>({
  enabled: false,
  hasActivity: false,
  retry: ignore,
  set: ignore,
  state: LOADING,
});

const readState = async (): Promise<ExperimentalState> => {
  try {
    const setting = await getExperimental();
    return { ...setting, error: null, saving: false, status: "ready" };
  } catch (error) {
    return {
      message: getErrorMessage(error, "Settings could not be read."),
      status: "error",
    };
  }
};

const settled = (
  current: ExperimentalState,
  enabled: boolean,
  {
    saving = false,
    error = null,
  }: { saving?: boolean; error?: string | null } = {}
): ExperimentalState => ({
  enabled,
  error,
  hasActivity: current.status === "ready" && current.hasActivity,
  saving,
  status: "ready",
});

export function ExperimentalProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ExperimentalState>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const next = await readState();
      if (!cancelled) {
        setState(next);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((value) => value + 1);
  }, []);

  const set = useCallback(async (enabled: boolean) => {
    setState((current) => settled(current, enabled, { saving: true }));
    try {
      const saved = await setExperimental(enabled);
      setState((current) => settled(current, saved));
    } catch (error) {
      setState((current) =>
        settled(current, !enabled, {
          error: getErrorMessage(error, "The setting could not be saved."),
        })
      );
    }
  }, []);

  const value = useMemo<ExperimentalContextValue>(() => {
    const ready = state.status === "ready" ? state : null;
    return {
      enabled: ready?.enabled ?? false,
      hasActivity: ready?.hasActivity ?? false,
      retry,
      set,
      state,
    };
  }, [retry, set, state]);

  return <ExperimentalContext value={value}>{children}</ExperimentalContext>;
}

export const useExperimental = (): ExperimentalContextValue =>
  use(ExperimentalContext);
