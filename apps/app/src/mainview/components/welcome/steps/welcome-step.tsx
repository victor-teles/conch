import { motion } from "motion/react";

import { ConchMark } from "@/components/brand/conch-mark";
import { StepHeading } from "@/components/welcome/step-heading";
import { useMotionPreset } from "@/lib/motion";

export function WelcomeStep() {
  const { reduced, soft } = useMotionPreset();
  return (
    <div className="flex flex-col gap-7">
      <motion.div
        animate={{ opacity: 1, rotate: 0, scale: 1 }}
        initial={
          reduced
            ? { opacity: 0, rotate: 0, scale: 1 }
            : { opacity: 0, rotate: -10, scale: 0.82 }
        }
        transition={soft}
      >
        <ConchMark className="size-14 text-brand" />
      </motion.div>
      <StepHeading description="Ask your database a question from any app, and keep the answers you need.">
        Welcome to Conch
      </StepHeading>
    </div>
  );
}
