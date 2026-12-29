import type { SetLauncherHotkeyResult } from "@conch/rpc";

import { useCallback, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import { setPlatform } from "@/lib/platform";
import { mockIpc } from "@/test/ipc-mock";

import { HotkeyRecorder } from "./hotkey-recorder";
import { UNSUPPORTED_KEY_MESSAGE } from "./use-hotkey-recorder";

type ChangeResult = (accelerator: string) => SetLauncherHotkeyResult;

const accept: ChangeResult = (accelerator) => ({ accelerator, ok: true });

function Harness({
  initial,
  respond,
  onChange,
}: {
  initial: string;
  respond: ChangeResult;
  onChange: (accelerator: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const handleChange = useCallback(
    async (accelerator: string) => {
      onChange(accelerator);
      const result = respond(accelerator);
      await Promise.resolve();
      if (result.ok) {
        setValue(result.accelerator);
      }
      return result;
    },
    [onChange, respond]
  );
  return (
    <div>
      <HotkeyRecorder
        onChange={handleChange}
        value={value}
        variant="settings"
      />
      <button type="button">Elsewhere</button>
    </div>
  );
}

const renderRecorder = ({
  initial = "Option+Shift+Space",
  respond = accept,
} = {}) => {
  const pauses: boolean[] = [];
  mockIpc({
    pauseLauncherHotkey: (payload) => {
      pauses.push(Boolean(payload.paused));
      return null;
    },
  });
  const onChange = vi.fn();
  const screen = render(
    <Harness initial={initial} onChange={onChange} respond={respond} />
  );
  const recorder = screen.getByRole("button", {
    name: /hotkey|press the keys/i,
  });
  return { onChange, pauses, recorder, screen };
};

describe("hotkeyRecorder", () => {
  it("shows the current keys and starts recording on click", async () => {
    const { pauses, recorder, screen } = renderRecorder();
    await expect
      .element(recorder)
      .toHaveAccessibleName("Hotkey ⌥ ⇧ Space. Press to change it.");
    expect(screen.container).toMatchSnapshot();
    await recorder.click();
    await expect.element(recorder).toHaveAttribute("aria-pressed", "true");
    await expect
      .element(screen.getByText("Press the keys you want"))
      .toBeVisible();
    await expect.poll(() => pauses).toStrictEqual([true]);
    expect(screen.container).toMatchSnapshot();
  });

  it("ignores a lone modifier and takes the first full combo", async () => {
    const { onChange, pauses, recorder, screen } = renderRecorder();
    await recorder.click();
    await userEvent.keyboard("{Control>}");
    await expect
      .element(screen.getByLabelText("⌃", { exact: true }))
      .toBeVisible();
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Alt>}k{/Alt}{/Control}");
    await expect
      .poll(() => onChange.mock.calls)
      .toStrictEqual([["Control+Option+K"]]);
    await expect
      .element(screen.getByLabelText("⌃ ⌥ K", { exact: true }))
      .toBeVisible();
    await expect.poll(() => pauses).toStrictEqual([true, false]);
    await expect
      .element(screen.getByRole("button", { name: "Reset to ⌥⇧Space" }))
      .toBeVisible();
  });

  it("cancels on Esc without changing anything, and resumes the hotkey", async () => {
    const { onChange, pauses, recorder } = renderRecorder();
    await recorder.click();
    await userEvent.keyboard("{Escape}");
    await expect.element(recorder).toHaveAttribute("aria-pressed", "false");
    expect(onChange).not.toHaveBeenCalled();
    await expect.poll(() => pauses).toStrictEqual([true, false]);
  });

  it("stops and resumes the hotkey when focus leaves", async () => {
    const { onChange, pauses, recorder, screen } = renderRecorder();
    await recorder.click();
    await screen.getByRole("button", { name: "Elsewhere" }).click();
    await expect.element(recorder).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => pauses).toStrictEqual([true, false]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("resumes the hotkey when it unmounts mid-recording", async () => {
    const { pauses, recorder, screen } = renderRecorder();
    await recorder.click();
    await expect.poll(() => pauses).toStrictEqual([true]);
    screen.unmount();
    await expect.poll(() => pauses).toStrictEqual([true, false]);
  });

  it("keeps the old keys and shows why when bun refuses", async () => {
    const message = "That shortcut belongs to Spotlight. Choose another.";
    const { recorder, screen } = renderRecorder({
      respond: () => ({ message, ok: false }),
    });
    await recorder.click();
    await userEvent.keyboard("{Meta>} {/Meta}");
    await expect.element(screen.getByRole("alert")).toHaveTextContent(message);
    await expect
      .element(screen.getByLabelText("⌥ ⇧ Space", { exact: true }))
      .toBeVisible();
    expect(screen.container).toMatchSnapshot();
  });

  it("refuses a key it can't name", async () => {
    const { onChange, recorder, screen } = renderRecorder();
    await recorder.click();
    await userEvent.keyboard("{Control>}{Backspace}{/Control}");
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(UNSUPPORTED_KEY_MESSAGE);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the recorded keys away from the page's own shortcuts", async () => {
    const pageKeys = vi.fn();
    window.addEventListener("keydown", pageKeys);
    const { recorder } = renderRecorder();
    await recorder.click();
    await userEvent.keyboard("{Control>}{Alt>}k{/Alt}{/Control}");
    window.removeEventListener("keydown", pageKeys);
    expect(pageKeys).not.toHaveBeenCalled();
  });

  it("resets to the default hotkey", async () => {
    const { onChange, screen } = renderRecorder({
      initial: "Control+Option+K",
    });
    await screen.getByRole("button", { name: "Reset to ⌥⇧Space" }).click();
    expect(onChange).toHaveBeenCalledWith("Option+Shift+Space");
    await expect
      .element(screen.getByLabelText("⌥ ⇧ Space", { exact: true }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Reset to ⌥⇧Space" }))
      .not.toBeInTheDocument();
  });
});

describe("hotkeyRecorder on Windows", () => {
  it("names the held keys and keeps the spelling bun expects", async () => {
    setPlatform("windows");
    const { onChange, recorder, screen } = renderRecorder();
    await expect
      .element(recorder)
      .toHaveAccessibleName("Hotkey Alt Shift Space. Press to change it.");
    await recorder.click();
    await userEvent.keyboard("{Control>}{Alt>}");
    await expect
      .element(screen.getByLabelText("Ctrl Alt", { exact: true }))
      .toBeVisible();
    await userEvent.keyboard("k{/Alt}{/Control}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("Control+Option+K");
    await expect
      .element(screen.getByLabelText("Ctrl Alt K", { exact: true }))
      .toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "Reset to Alt+Shift+Space" }))
      .toBeVisible();
  });

  it("records the Windows key as Command", async () => {
    setPlatform("windows");
    const { onChange, recorder, screen } = renderRecorder();
    await recorder.click();
    await userEvent.keyboard("{Meta>}j{/Meta}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("Command+J");
    await expect
      .element(screen.getByLabelText("Win J", { exact: true }))
      .toBeVisible();
  });
});
