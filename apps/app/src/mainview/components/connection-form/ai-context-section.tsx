import { ChevronDown } from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

import type { FormState } from "./connection-form-state";
import type { AiContextHandlers } from "./use-connection-ai-context";

import { AiNotesField } from "./ai-notes-field";
import { PiiRedactionField } from "./pii-redaction-field";
import { ValueHintsField } from "./value-hints-field";

type AiContextForm = Pick<
  FormState,
  | "aiNotes"
  | "customPiiPatterns"
  | "environment"
  | "piiRedaction"
  | "valueHints"
>;

interface AiContextSectionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: AiContextForm;
  handlers: AiContextHandlers;
}

export const AiContextSection = ({
  open,
  onOpenChange,
  form,
  handlers,
}: AiContextSectionProps) => {
  const { aiNotes, customPiiPatterns, environment, piiRedaction, valueHints } =
    form;

  return (
    <Collapsible onOpenChange={onOpenChange} open={open}>
      <CollapsibleTrigger
        render={
          <button
            className="
              text-section-label flex w-full items-center gap-1.5
              hover:text-foreground
            "
            type="button"
          >
            <ChevronDown
              className={cn(
                "size-3 transition-transform",
                open && "rotate-180"
              )}
            />
            AI context
          </button>
        }
      />
      <CollapsibleContent className="grid gap-3 pt-3">
        <AiNotesField onChange={handlers.handleAiNotesChange} value={aiNotes} />
        <ValueHintsField
          environment={environment}
          onChange={handlers.handleValueHintsChange}
          valueHints={valueHints}
        />
        <PiiRedactionField
          customPiiPatterns={customPiiPatterns}
          environment={environment}
          handlers={handlers}
          piiRedaction={piiRedaction}
        />
      </CollapsibleContent>
    </Collapsible>
  );
};
