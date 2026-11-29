import { AnimatePresence, motion } from "motion/react";

import { useLauncherAccelerator } from "@/components/launcher/use-launcher-accelerator";
import { toggleLauncher } from "@/lib/ipc";
import { useMotionPreset } from "@/lib/motion";

import { useWelcomeFlow } from "./use-welcome-flow";
import { useWelcomeKeys } from "./use-welcome-keys";
import { WelcomeFooter } from "./welcome-footer";
import { WelcomeStepBody } from "./welcome-step-body";

export const WELCOME_WINDOW_KEY = "welcome:main";
const SLIDE = 24;

export function WelcomeView() {
  const flow = useWelcomeFlow();
  const { reduced, soft, fadeOut } = useMotionPreset();
  const offset = reduced ? 0 : SLIDE * flow.direction;

  useWelcomeKeys({
    canGoBack: flow.step !== "welcome",
    launcherHotkey: useLauncherAccelerator(),
    onBack: flow.handleBack,
    onLauncher: () => toggleLauncher(WELCOME_WINDOW_KEY),
    onPrimary: flow.handlePrimary,
  });

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="electrobun-webkit-app-region-drag h-[52px] shrink-0" />
      <main className="min-h-0 flex-1 overflow-y-auto px-14 pt-6 pb-8">
        <AnimatePresence custom={offset} initial={false} mode="wait">
          <motion.section
            animate="center"
            custom={offset}
            exit="exit"
            initial="enter"
            key={flow.step}
            variants={{
              center: { opacity: 1, transition: soft, x: 0 },
              // The leaving step reads the new direction through `custom`.
              enter: (from: number) => ({ opacity: 0, x: from }),
              exit: (from: number) => ({
                opacity: 0,
                transition: fadeOut,
                x: -from,
              }),
            }}
          >
            <WelcomeStepBody flow={flow} />
          </motion.section>
        </AnimatePresence>
      </main>
      <WelcomeFooter flow={flow} />
    </div>
  );
}
