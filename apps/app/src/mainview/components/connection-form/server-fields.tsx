import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_PORTS } from "@/lib/connections";
import { cn } from "@/lib/utils";

import type { FormState } from "./connection-form-state";
import type { HostHandlers } from "./use-connection-tls";

import { getUsernamePlaceholder } from "./lib";

interface ServerFieldsProps {
  form: FormState;
  hasHost: boolean;
  hasUsername: boolean;
  hostHandlers: HostHandlers;
  onSrvChange: (srv: boolean) => void;
  updateField: (
    key: keyof FormState
  ) => (e: React.ChangeEvent<HTMLInputElement>) => void;
}

interface HostRowProps {
  form: FormState;
  hostHandlers: HostHandlers;
  updateField: ServerFieldsProps["updateField"];
}

const HostRow = ({ form, hostHandlers, updateField }: HostRowProps) => {
  const showPort = !(form.type === "mongodb" && form.srv);
  return (
    <div className={cn("grid gap-3", showPort && "grid-cols-[1fr_100px]")}>
      <div className="grid gap-1.5">
        <Label htmlFor="conn-host">Host</Label>
        <Input
          aria-describedby="conn-host-hint"
          id="conn-host"
          onChange={hostHandlers.handleHostChange}
          onPaste={hostHandlers.handleHostPaste}
          placeholder="localhost"
          required
          value={form.host}
        />
        <p className="text-xs text-muted-foreground" id="conn-host-hint">
          Paste a connection URL here to fill the form.
        </p>
      </div>
      {showPort && (
        <div className="grid content-start gap-1.5">
          <Label htmlFor="conn-port">Port</Label>
          <Input
            id="conn-port"
            onChange={updateField("port")}
            placeholder={String(DEFAULT_PORTS[form.type])}
            required
            type="number"
            value={form.port}
          />
        </div>
      )}
    </div>
  );
};

export const ServerFields = ({
  form,
  hasHost,
  hasUsername,
  hostHandlers,
  onSrvChange,
  updateField,
}: ServerFieldsProps) => (
  <>
    {hasHost && (
      <HostRow
        form={form}
        hostHandlers={hostHandlers}
        updateField={updateField}
      />
    )}

    {form.type === "mongodb" && hasHost && (
      <Label className="flex items-center gap-2 font-normal">
        <Checkbox checked={form.srv} onCheckedChange={onSrvChange} />
        SRV record (Atlas)
      </Label>
    )}

    {hasUsername && (
      <div className="grid gap-1.5">
        <Label htmlFor="conn-username">Username</Label>
        <Input
          id="conn-username"
          onChange={updateField("username")}
          placeholder={getUsernamePlaceholder(form.type)}
          value={form.username}
        />
      </div>
    )}

    {form.type === "mongodb" && hasUsername && (
      <div className="grid gap-1.5">
        <Label htmlFor="conn-auth-source">Auth source</Label>
        <Input
          id="conn-auth-source"
          onChange={updateField("authSource")}
          placeholder="admin"
          value={form.authSource}
        />
        <p className="text-xs text-muted-foreground">
          Database where the user was created. Defaults to admin.
        </p>
      </div>
    )}

    {hasHost && (
      <div className="grid gap-1.5">
        <Label htmlFor="conn-password">Password</Label>
        <Input
          id="conn-password"
          onChange={updateField("password")}
          placeholder="••••••••"
          type="password"
          value={form.password}
        />
      </div>
    )}
  </>
);
