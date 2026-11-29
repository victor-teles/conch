import type { LoginItemStatus } from "@conch/rpc";

import { OpenLoginItemsButton } from "@/components/login-item/open-login-items-button";
import {
  APPROVAL_NOTE,
  UNAVAILABLE_NOTE,
} from "@/components/login-item/use-login-item";
import { Checkbox } from "@/components/ui/checkbox";

export interface LoginItemChoiceState {
  wanted: boolean;
  // null while bun is still answering.
  status: LoginItemStatus | null;
  onChange: (wanted: boolean) => void;
}

interface LoginItemChoiceProps {
  choice: LoginItemChoiceState;
  disabled: boolean;
}

const noteOf = (status: LoginItemStatus | null): string => {
  if (status === "requires-approval") {
    return APPROVAL_NOTE;
  }
  return status === "unavailable"
    ? UNAVAILABLE_NOTE
    : "Keeps your hotkey working after a restart.";
};

export function LoginItemChoice({ choice, disabled }: LoginItemChoiceProps) {
  const unavailable = choice.status === "unavailable";
  const handleChange = choice.onChange;
  return (
    <div className="flex items-start justify-between gap-4">
      {/* oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the checkbox is inside the label, next to its name */}
      <label className="flex items-start gap-3">
        <Checkbox
          aria-label="Open Conch at login"
          checked={choice.wanted && !unavailable}
          className="mt-0.5"
          disabled={disabled || unavailable || choice.status === null}
          onCheckedChange={handleChange}
        />
        <span className="flex flex-col gap-0.5">
          <span className="type-body text-foreground">Open Conch at login</span>
          <span className="type-meta text-panel-muted">
            {noteOf(choice.status)}
          </span>
        </span>
      </label>
      {choice.status === "requires-approval" ? <OpenLoginItemsButton /> : null}
    </div>
  );
}
