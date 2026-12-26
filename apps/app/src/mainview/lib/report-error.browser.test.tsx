import { describe, expect, it, vi } from "vitest";

import { createErrorReporter, reportWindowErrors } from "./report-error";

const sender = () =>
  vi.fn<(detail: string) => Promise<void>>().mockResolvedValue();

describe("createErrorReporter", () => {
  it("sends the stack once per error", () => {
    const send = sender();
    const report = createErrorReporter(send);
    const error = new Error("boom");
    report(error);
    report(error);
    report("plain text");

    expect(send.mock.calls).toStrictEqual([[error.stack], ["plain text"]]);
  });

  it("stops after twenty different errors", () => {
    const send = sender();
    const report = createErrorReporter(send);
    for (let index = 0; index < 30; index += 1) {
      report(`error ${index}`);
    }
    expect(send).toHaveBeenCalledTimes(20);
  });

  it("does not fail when the report cannot be sent", async () => {
    const send = vi.fn().mockRejectedValue(new Error("no bridge"));
    createErrorReporter(send)("lost");
    await expect.poll(() => send.mock.calls.length).toBe(1);
  });
});

describe("reportWindowErrors", () => {
  it("reports uncaught errors and rejections", () => {
    const target = new EventTarget() as Window;
    const report = vi.fn();
    reportWindowErrors(target, report);
    const error = new Error("boom");
    target.dispatchEvent(new ErrorEvent("error", { error }));
    const { promise } = Promise.withResolvers<never>();
    target.dispatchEvent(
      new PromiseRejectionEvent("unhandledrejection", {
        promise,
        reason: error,
      })
    );
    expect(report.mock.calls).toStrictEqual([[error], [error]]);
  });
});
