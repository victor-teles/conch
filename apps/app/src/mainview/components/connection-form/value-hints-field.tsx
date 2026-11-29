import { effectiveValueHints } from "@conch/core/client";

import type { ConnectionEnvironment } from "@/lib/connections";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

interface ValueHintsFieldProps {
  valueHints: boolean | undefined;
  environment: ConnectionEnvironment | "";
  onChange: (checked: boolean) => void;
}

export const ValueHintsField = ({
  valueHints,
  environment,
  onChange,
}: ValueHintsFieldProps) => {
  const autoDisabled = valueHints === undefined && environment === "prod";

  return (
    <div className="grid gap-1.5">
      <Label className="flex items-center gap-2 font-normal">
        <Checkbox
          checked={effectiveValueHints({ environment, valueHints })}
          onCheckedChange={onChange}
        />
        Send the values of category columns (such as status or plan)
      </Label>
      <p className="pl-6 text-xs text-muted-foreground">
        Up to 20 distinct values per column, read from a sample of 5,000 rows.
      </p>
      {autoDisabled && (
        <p className="pl-6 text-xs text-warning">
          Off by default for production connections.
        </p>
      )}
    </div>
  );
};
