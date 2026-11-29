import type { Dispatch, SetStateAction } from "react";

import { useMemo, useState } from "react";

import type { FormState } from "./connection-form-state";

export interface AiContextHandlers {
  handlePiiRedactionChange: (checked: boolean) => void;
  handleCustomPiiPatternsChange: (
    e: React.ChangeEvent<HTMLTextAreaElement>
  ) => void;
  handleValueHintsChange: (checked: boolean) => void;
  handleAiNotesChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
}

export const useConnectionAiContext = (
  initial: FormState,
  setForm: Dispatch<SetStateAction<FormState>>
) => {
  const [aiContextOpen, setAiContextOpen] = useState(
    Boolean(initial.piiRedaction || initial.aiNotes)
  );

  const aiContextHandlers = useMemo<AiContextHandlers>(
    () => ({
      handleAiNotesChange: (e) => {
        const aiNotes = e.target.value;
        setForm((prev) => ({ ...prev, aiNotes }));
      },
      handleCustomPiiPatternsChange: (e) => {
        const customPiiPatterns = e.target.value;
        setForm((prev) => ({ ...prev, customPiiPatterns }));
      },
      handlePiiRedactionChange: (piiRedaction) => {
        setForm((prev) => ({ ...prev, piiRedaction }));
      },
      handleValueHintsChange: (valueHints) => {
        setForm((prev) => ({ ...prev, valueHints }));
      },
    }),
    [setForm]
  );

  return { aiContextHandlers, aiContextOpen, setAiContextOpen };
};
