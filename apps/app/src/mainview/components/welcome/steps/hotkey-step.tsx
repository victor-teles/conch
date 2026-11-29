import { HotkeyKeycaps } from "@/components/welcome/hotkey-keycaps";
import { StepHeading } from "@/components/welcome/step-heading";

export function HotkeyStep() {
  return (
    <div className="flex flex-col gap-8">
      <StepHeading description="Press it from any app to open Conch. Click it to choose another.">
        Your hotkey
      </StepHeading>
      <HotkeyKeycaps mode="record" />
      <p className="type-meta text-panel-muted">
        Press it again, or Esc, to go back to what you were doing. You can
        change it later in Settings.
      </p>
    </div>
  );
}
