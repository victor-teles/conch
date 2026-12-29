import type { AiSettingsFormModel } from "@/components/launcher/views/settings/use-ai-settings-form";

import { AiSettingsForm } from "@/components/launcher/views/settings/ai-settings-form";
import { StepHeading } from "@/components/welcome/step-heading";
import { platformCopy } from "@/lib/platform-copy";

interface AiStepProps {
  form: AiSettingsFormModel;
}

export function AiStep({ form }: AiStepProps) {
  return (
    <div className="flex flex-col gap-5">
      <StepHeading
        description={`Pick a provider and paste a key, or run a local model. The key is encrypted on ${platformCopy().thisComputer}.`}
      >
        Choose how Conch writes SQL
      </StepHeading>
      <div className="-mx-4">
        <AiSettingsForm form={form} variant="welcome" />
      </div>
      <p className="type-meta text-panel-muted">
        Skipping is fine: you can still run SQL with &gt; and browse tables with
        #.
      </p>
    </div>
  );
}
