import { isAiConfigured } from "@conch/rpc";
import { useEffect, useState } from "react";

import { getAiSettings, onLauncherDataChanged } from "@/lib/ipc";

// null until the settings are known; a failed read stays unknown so the
// launcher never nags about setup it could not verify.
export const useAiReadiness = (): boolean | null => {
  const [ready, setReady] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(
    () => onLauncherDataChanged(() => setAttempt((value) => value + 1)),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const settings = await getAiSettings();
        if (!cancelled) {
          setReady(isAiConfigured(settings));
        }
      } catch {
        if (!cancelled) {
          setReady(null);
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return ready;
};
