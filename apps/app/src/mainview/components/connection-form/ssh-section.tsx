import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import type { FormState } from "./connection-form-state";

type SshField = "sshHost" | "sshPort" | "sshUser" | "sshIdentityFile";

interface SshSectionProps {
  form: FormState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFieldChange: (
    key: SshField
  ) => (event: React.ChangeEvent<HTMLInputElement>) => void;
  onPickIdentityFile: () => void;
}

export const SshSection = ({
  form,
  open,
  onOpenChange,
  onFieldChange,
  onPickIdentityFile,
}: SshSectionProps) => (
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
            className={cn("size-3 transition-transform", open && "rotate-180")}
          />
          SSH tunnel
        </button>
      }
    />
    <CollapsibleContent className="grid gap-3 pt-3">
      <div className="grid grid-cols-[1fr_100px] gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="conn-ssh-host">SSH host</Label>
          <Input
            autoCapitalize="none"
            autoCorrect="off"
            id="conn-ssh-host"
            onChange={onFieldChange("sshHost")}
            placeholder="bastion.example.com or an ssh config alias"
            spellCheck={false}
            value={form.sshHost}
          />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="conn-ssh-port">SSH port</Label>
          <Input
            id="conn-ssh-port"
            onChange={onFieldChange("sshPort")}
            placeholder="22"
            type="number"
            value={form.sshPort}
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="conn-ssh-user">SSH user</Label>
        <Input
          autoCapitalize="none"
          autoCorrect="off"
          id="conn-ssh-user"
          onChange={onFieldChange("sshUser")}
          placeholder="From your ssh config"
          spellCheck={false}
          value={form.sshUser}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="conn-ssh-identity">Identity file</Label>
        <div className="flex gap-2">
          <Input
            className="min-w-0 flex-1 font-mono text-xs"
            id="conn-ssh-identity"
            onChange={onFieldChange("sshIdentityFile")}
            placeholder="From your ssh config or agent"
            spellCheck={false}
            value={form.sshIdentityFile}
          />
          <Button
            onClick={onPickIdentityFile}
            size="sm"
            type="button"
            variant="outline"
          >
            Choose…
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Uses your ssh config, agent and known hosts. Conch does not ask for
        passwords.
      </p>
    </CollapsibleContent>
  </Collapsible>
);
