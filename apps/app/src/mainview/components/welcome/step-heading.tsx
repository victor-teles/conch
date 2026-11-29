import type { ReactNode } from "react";

import { useEffect, useRef } from "react";

interface StepHeadingProps {
  children: ReactNode;
  description: ReactNode;
  // Takes focus again when this changes; null leaves focus where it is.
  focusKey?: string | null;
}

// Each step mounts fresh, so its heading takes focus and is announced.
export function StepHeading({
  children,
  description,
  focusKey,
}: StepHeadingProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusKey !== null) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [focusKey]);

  return (
    <div className="flex flex-col gap-2">
      <h1
        className="text-[22px] leading-7 font-[620] tracking-[-0.012em] text-foreground outline-none"
        ref={heading}
        tabIndex={-1}
      >
        {children}
      </h1>
      <p className="max-w-[46ch] type-body text-[14px] leading-5 text-panel-muted">
        {description}
      </p>
    </div>
  );
}
