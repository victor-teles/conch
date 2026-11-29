import { AnimatePresence, motion } from "motion/react";

import type { ConnectionEnvironment } from "@/lib/connections";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { AiContextHandlers } from "./use-connection-ai-context";

import { effectivePiiEnabled } from "./lib";

interface PiiRedactionFieldProps {
  piiRedaction: boolean | undefined;
  customPiiPatterns: string;
  environment: ConnectionEnvironment | "";
  handlers: Pick<
    AiContextHandlers,
    "handleCustomPiiPatternsChange" | "handlePiiRedactionChange"
  >;
}

export const PiiRedactionField = ({
  piiRedaction,
  customPiiPatterns,
  environment,
  handlers,
}: PiiRedactionFieldProps) => {
  const isEnabled = effectivePiiEnabled(piiRedaction, environment);
  const autoEnabled = piiRedaction === undefined && environment === "prod";

  return (
    <>
      <div className="grid gap-1.5">
        <Label className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={isEnabled}
            onCheckedChange={handlers.handlePiiRedactionChange}
          />
          Redact PII from schema context
        </Label>
        <p className="pl-6 text-xs text-muted-foreground">
          Scrubs emails, phone numbers, API keys, and similar patterns from
          schema context before sending to AI providers.
        </p>
        {autoEnabled && (
          <p className="pl-6 text-xs text-warning">
            Enabled automatically for production connections.
          </p>
        )}
      </div>

      <AnimatePresence initial={false}>
        {isEnabled && (
          <motion.div
            animate={{ height: "auto", opacity: 1 }}
            className="grid gap-1.5 overflow-hidden"
            exit={{ height: 0, opacity: 0 }}
            initial={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
            <Label htmlFor="conn-pii-patterns">Custom patterns</Label>
            <Textarea
              className="min-h-18 resize-y font-mono text-xs"
              id="conn-pii-patterns"
              onChange={handlers.handleCustomPiiPatternsChange}
              placeholder={"# one regex per line\ncustomer_id_\\d+"}
              value={customPiiPatterns}
            />
            <p className="text-xs text-muted-foreground">
              Each line is a JavaScript RegExp. No delimiters needed.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
