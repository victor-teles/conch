import type { AiProvider } from "@conch/rpc";
import type { ChangeEvent } from "react";

import { AI_PROVIDER_INFO, AI_PROVIDERS, isAiProvider } from "@conch/rpc";
import { useCallback } from "react";

import { cn } from "@/lib/utils";

const HINTS: Record<AiProvider, string> = {
  anthropic: "Claude models",
  google: "Gemini models",
  local: "Ollama, LM Studio, any compatible server",
  openai: "GPT models",
  openrouter: "Many providers, one key",
};

interface ProviderChoicesProps {
  value: AiProvider;
  onChange: (provider: AiProvider) => void;
}

export function ProviderChoices({ value, onChange }: ProviderChoicesProps) {
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      if (isAiProvider(event.target.value)) {
        onChange(event.target.value);
      }
    },
    [onChange]
  );

  return (
    <fieldset className="grid gap-0.5 px-4 pb-2">
      <legend className="sr-only">Provider</legend>
      {AI_PROVIDERS.map((provider) => (
        // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- the provider's name is text inside the label, next to its radio
        <label
          className={cn(
            "flex h-9 cursor-default items-center gap-3 rounded-[8px] px-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            provider === value ? "bg-row-active" : "hover:bg-row-hover"
          )}
          key={provider}
        >
          <input
            checked={provider === value}
            className="size-3.5 accent-primary"
            name="ai-provider"
            onChange={handleChange}
            type="radio"
            value={provider}
          />
          <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
            <span className="truncate type-body text-foreground">
              {AI_PROVIDER_INFO[provider].label}
            </span>
            <span className="truncate type-meta text-panel-muted">
              {HINTS[provider]}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
