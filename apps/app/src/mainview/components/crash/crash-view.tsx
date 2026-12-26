import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import {
  hideLauncher,
  onLauncherDismiss,
  onLauncherToggle,
  revealLog,
} from "@/lib/ipc";

interface CrashViewProps {
  reload?: () => void;
}

const reloadWindow = () => window.location.reload();
const handleReveal = () => revealLog();

// Only the launcher receives these messages. With its views gone, nothing else
// would hide the always-on-top panel.
const useLeavesOnDismiss = (reload: () => void) => {
  useEffect(() => {
    const leave = async () => {
      await hideLauncher();
      reload();
    };
    const stopDismiss = onLauncherDismiss(leave);
    const stopToggle = onLauncherToggle(leave);
    return () => {
      stopDismiss();
      stopToggle();
    };
  }, [reload]);
};

export function CrashView({ reload = reloadWindow }: CrashViewProps) {
  useLeavesOnDismiss(reload);
  return (
    <div className="p-5">
      <div
        className="grid gap-3 rounded-[12px] launcher-material p-5"
        role="alert"
      >
        <div className="grid gap-1">
          <p className="type-title text-foreground">
            This window stopped working.
          </p>
          <p className="type-body text-panel-muted">
            Your connections and widgets are safe. What went wrong is in the
            log.
          </p>
        </div>
        <div className="flex gap-2">
          <Button autoFocus onClick={reload}>
            Reload
          </Button>
          <Button onClick={handleReveal} variant="outline">
            Reveal Log
          </Button>
        </div>
      </div>
    </div>
  );
}
