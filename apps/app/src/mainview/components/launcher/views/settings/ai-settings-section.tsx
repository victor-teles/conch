import { AiSettingsForm } from "./ai-settings-form";
import { useAiSettingsForm } from "./use-ai-settings-form";

export function AiSettingsSection() {
  const form = useAiSettingsForm();
  return <AiSettingsForm form={form} variant="settings" />;
}
