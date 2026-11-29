import type { FinishOnboardingRequest, WelcomeTryView } from "@conch/rpc";

import { getConfig, saveConfig } from "@conch/core";
import { z } from "zod";

const OnboardingOutcome = z.enum([
  "finished",
  "skipped",
  "closed",
  "existing-user",
]);
export type OnboardingOutcome = z.infer<typeof OnboardingOutcome>;

const OnboardingRecord = z.object({
  completedAt: z.string().min(1).max(64),
  outcome: OnboardingOutcome,
});
export type OnboardingRecord = z.infer<typeof OnboardingRecord>;

export type WelcomeDecision = "open" | "mark-existing" | "skip";

export const shouldOpenWelcome = (
  record: OnboardingRecord | undefined,
  connectionCount: number
): WelcomeDecision => {
  if (record) {
    return "skip";
  }
  return connectionCount > 0 ? "mark-existing" : "open";
};

const MAX_PROMPT = 2000;

const TryView = z.union([
  z.literal("root"),
  z.object({
    connection: z.string().min(1).max(200).nullable(),
    kind: z.literal("ask-draft"),
    prompt: z.string().min(1).max(MAX_PROMPT),
  }),
]);

const FinishRequest = z.object({
  outcome: z.enum(["finished", "skipped"]),
  tryView: TryView.nullable(),
});

export const parseFinishRequest = (raw: unknown): FinishOnboardingRequest =>
  FinishRequest.parse(raw);

// A malformed value reads as absent, so the next write replaces it.
export const readOnboarding = async (): Promise<
  OnboardingRecord | undefined
> => {
  const config = await getConfig();
  return OnboardingRecord.safeParse(config.onboarding).data;
};

export const writeOnboarding = async (
  outcome: OnboardingOutcome,
  now: Date
): Promise<void> => {
  const record = OnboardingRecord.parse({
    completedAt: now.toISOString(),
    outcome,
  });
  await saveConfig({ ...(await getConfig()), onboarding: record });
};

interface OnboardingDeps {
  countConnections(): Promise<number>;
  now(): Date;
  openWindow(): Promise<void>;
  closeWindow(): void;
  showLauncher(view: WelcomeTryView): void;
}

export const createOnboarding = ({
  countConnections,
  now,
  openWindow,
  closeWindow,
  showLauncher,
}: OnboardingDeps) => ({
  // Never blocks startup: any failure opens nothing.
  decideAtLaunch: async (): Promise<WelcomeDecision> => {
    try {
      const record = await readOnboarding();
      // Reading connections can touch the keychain; skip it once recorded.
      const count = record ? 0 : await countConnections();
      const decision = shouldOpenWelcome(record, count);
      if (decision === "mark-existing") {
        await writeOnboarding("existing-user", now());
      }
      return decision;
    } catch (error) {
      console.error(`[onboarding] could not decide: ${String(error)}`);
      return "skip";
    }
  },
  finish: async (raw: unknown): Promise<void> => {
    const request = parseFinishRequest(raw);
    await writeOnboarding(request.outcome, now());
    closeWindow();
    showLauncher(request.tryView ?? "root");
  },
  open: openWindow,
  windowClosed: async (): Promise<void> => {
    try {
      if (!(await readOnboarding())) {
        await writeOnboarding("closed", now());
      }
    } catch (error) {
      console.error(
        `[onboarding] could not record the close: ${String(error)}`
      );
    }
  },
});

export type Onboarding = ReturnType<typeof createOnboarding>;
