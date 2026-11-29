import type { SegmentOption } from "@/components/ui/segmented-control";
import type { TlsMode } from "@/lib/ipc";

import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";

const TLS_OPTIONS: readonly SegmentOption<TlsMode>[] = [
  { label: "Off", value: "off" },
  { label: "Require", value: "require" },
  { label: "Verify", value: "verify" },
];

const ENCRYPTED_OPTIONS = TLS_OPTIONS.filter(({ value }) => value !== "off");

const TLS_HINTS: Record<TlsMode, string> = {
  off: "The connection is not encrypted.",
  require: "Encrypt the connection. The certificate is not checked.",
  verify:
    "Encrypt the connection and check the server's certificate and host name.",
};

export type TlsChoices = "all" | "encrypted";

const fileName = (filePath: string): string =>
  filePath.split("/").pop() || filePath;

interface TlsFieldProps {
  mode: TlsMode;
  caCertPath: string;
  choices: TlsChoices;
  onModeChange: (mode: TlsMode) => void;
  onPickCaCert: () => void;
}

export const TlsField = ({
  mode,
  caCertPath,
  choices,
  onModeChange,
  onPickCaCert,
}: TlsFieldProps) => (
  <div className="grid gap-1.5">
    <span className="text-xs/relaxed leading-none font-medium">TLS</span>
    <div className="flex">
      <SegmentedControl
        label="TLS"
        onChange={onModeChange}
        options={choices === "all" ? TLS_OPTIONS : ENCRYPTED_OPTIONS}
        value={mode}
      />
    </div>
    <p className="text-xs text-muted-foreground">{TLS_HINTS[mode]}</p>
    {mode === "verify" && (
      <div className="flex min-w-0 items-center gap-2">
        <Button
          onClick={onPickCaCert}
          size="sm"
          type="button"
          variant="outline"
        >
          CA certificate…
        </Button>
        <span
          className="min-w-0 truncate text-xs text-muted-foreground"
          title={caCertPath || undefined}
        >
          {caCertPath ? fileName(caCertPath) : "System certificates"}
        </span>
      </div>
    )}
  </div>
);
