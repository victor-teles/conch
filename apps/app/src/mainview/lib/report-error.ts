import { reportRendererError } from "@/lib/ipc";

const MAX_REPORTS = 20;

const detailOf = (error: unknown): string =>
  error instanceof Error ? (error.stack ?? error.message) : String(error);

type SendDetail = (detail: string) => Promise<void>;

// Best effort: a report that fails has nowhere left to go.
const sendQuietly = async (send: SendDetail, detail: string): Promise<void> => {
  try {
    await send(detail);
  } catch {
    console.warn("[crash] could not report an error to the log");
  }
};

export type ErrorReporter = (error: unknown) => void;

// One failing render can throw on every frame, so repeats and the long tail
// stay out of the log.
export const createErrorReporter = (send: SendDetail): ErrorReporter => {
  const sent = new Set<string>();
  return (error) => {
    const detail = detailOf(error);
    if (sent.has(detail) || sent.size >= MAX_REPORTS) {
      return;
    }
    sent.add(detail);
    sendQuietly(send, detail);
  };
};

export const reportError = createErrorReporter(reportRendererError);

export const reportWindowErrors = (
  target: Window,
  report: ErrorReporter
): void => {
  target.addEventListener("error", (event) => {
    report(event.error ?? event.message);
  });
  target.addEventListener("unhandledrejection", (event) => {
    report(event.reason);
  });
};
