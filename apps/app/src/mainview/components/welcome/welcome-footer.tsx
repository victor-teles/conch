import { Pressable } from "@/components/motion/pressable";
import { Reveal } from "@/components/motion/reveal";
import { Kbd } from "@/components/ui/kbd";
import { ariaKeys, keyText } from "@/lib/key-labels";
import { cn } from "@/lib/utils";

import type { WelcomeFlow } from "./use-welcome-flow";

import { StepDots } from "./step-dots";

const BUTTON =
  "flex h-8 items-center gap-2 rounded-[8px] px-3.5 type-body focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50";

interface WelcomeFooterProps {
  flow: WelcomeFlow;
}

export function WelcomeFooter({ flow }: WelcomeFooterProps) {
  const { primary, skipLabel, step, finishState } = flow;
  const finishing = finishState.status === "finishing";

  return (
    <footer className="flex h-16 shrink-0 items-center gap-3 border-t border-panel-border px-10">
      <StepDots step={step} />
      {finishState.status === "failed" ? (
        <Reveal className="min-w-0 flex-1 truncate">
          <span className="type-meta text-danger-ink" role="alert">
            {finishState.message}
          </span>
        </Reveal>
      ) : (
        <span className="flex-1" />
      )}
      {step === "welcome" ? null : (
        <Pressable
          aria-keyshortcuts={ariaKeys("Meta+BracketLeft")}
          className={cn(BUTTON, "text-panel-muted hover:text-foreground")}
          onClick={flow.handleBack}
        >
          Back
        </Pressable>
      )}
      {skipLabel ? (
        <Pressable
          className={cn(BUTTON, "text-foreground hover:bg-row-hover")}
          onClick={flow.handleSkip}
        >
          {skipLabel}
        </Pressable>
      ) : null}
      <Pressable
        aria-keyshortcuts="Enter"
        className={cn(BUTTON, "bg-primary text-primary-foreground")}
        disabled={!primary.enabled || finishing}
        onClick={flow.handlePrimary}
      >
        {primary.label}
        <Kbd className="bg-primary-foreground/15 text-primary-foreground">
          {keyText("↵")}
        </Kbd>
      </Pressable>
    </footer>
  );
}
