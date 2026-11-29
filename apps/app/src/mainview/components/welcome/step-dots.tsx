import { cn } from "@/lib/utils";

import type { WelcomeStepId } from "./welcome-flow";

import { stepIndex, WELCOME_STEPS } from "./welcome-flow";

interface StepDotsProps {
  step: WelcomeStepId;
}

export function StepDots({ step }: StepDotsProps) {
  const current = stepIndex(step);
  return (
    <div
      aria-label={`Step ${current + 1} of ${WELCOME_STEPS.length}`}
      className="flex items-center gap-1.5"
      role="img"
    >
      {WELCOME_STEPS.map((item, index) => (
        <span
          aria-hidden
          className={cn(
            "size-1.5 rounded-full transition-colors duration-200 motion-reduce:transition-none",
            index === current && "bg-brand",
            index < current && "bg-foreground",
            index > current && "bg-panel-border"
          )}
          key={item}
        />
      ))}
    </div>
  );
}
