import { useCallback } from "react";

import { useFlashMessage } from "@/hooks/use-flash-message";
import { getErrorMessage } from "@/lib/error-message";

import type { RootNotice } from "./use-root-menus";

export const HAND_OFF_NOTICE_MS = 4000;

// Feedback opens in the browser and setup in its own window, so the panel
// gets out of the way once the other one is up.
export const useHandOff = (dismiss: () => void) => {
  const { flash, message: notice } =
    useFlashMessage<RootNotice>(HAND_OFF_NOTICE_MS);

  const run = useCallback(
    async (open: () => Promise<void>, failure: string) => {
      try {
        await open();
        dismiss();
      } catch (error) {
        flash({ done: false, message: getErrorMessage(error, failure) });
      }
    },
    [dismiss, flash]
  );

  return { notice, run };
};
