import { useIsPresent } from "motion/react";
import { useEffect, useEffectEvent } from "react";

const guard: { ask: (() => void) | null } = { ask: null };

// The launcher asks this before it replaces a view. A view with unsaved work
// answers no and tells the person what to do instead.
export const mayLeave = (): boolean => {
  if (!guard.ask) {
    return true;
  }
  guard.ask();
  return false;
};

// For a reset nobody asked for: it must not count as a request to leave.
export const isLeaveGuarded = (): boolean => guard.ask !== null;

export const useLeaveGuard = (active: boolean, onAsked: () => void): void => {
  const present = useIsPresent();
  const guarding = active && present;
  const handleAsked = useEffectEvent(onAsked);
  useEffect(() => {
    if (!guarding) {
      return;
    }
    guard.ask = () => handleAsked();
    return () => {
      guard.ask = null;
    };
  }, [guarding]);
};
