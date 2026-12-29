import type { LoginItemChoiceState } from "@/components/welcome/login-item-choice";
import type { ConnectedDatabase } from "@/components/welcome/welcome-flow";

import { FirstTryList } from "@/components/welcome/first-try-list";
import { HotkeyKeycaps } from "@/components/welcome/hotkey-keycaps";
import { LoginItemChoice } from "@/components/welcome/login-item-choice";
import { StepHeading } from "@/components/welcome/step-heading";
import { useFirstTries } from "@/components/welcome/use-first-tries";
import { keyText } from "@/lib/key-labels";

interface ReadyStepProps {
  connection: ConnectedDatabase | null;
  aiReady: boolean;
  busy: boolean;
  loginItem: LoginItemChoiceState;
  onTry: (prompt: string) => void;
}

const descriptionOf = (connection: ConnectedDatabase | null): string =>
  connection
    ? `Press your hotkey from any app, or start with one of these on ${connection.name}. Conch types it for you; ${keyText("↵ runs it.")}`
    : "Press your hotkey from any app. Add a database from the launcher when you’re ready.";

export function ReadyStep({
  connection,
  aiReady,
  busy,
  loginItem,
  onTry,
}: ReadyStepProps) {
  const tries = useFirstTries(connection, aiReady);
  return (
    <div className="flex flex-col gap-6">
      <StepHeading description={descriptionOf(connection)}>
        You’re all set
      </StepHeading>
      <HotkeyKeycaps mode="show" />
      <FirstTryList disabled={busy} onTry={onTry} tries={tries} />
      <LoginItemChoice choice={loginItem} disabled={busy} />
    </div>
  );
}
