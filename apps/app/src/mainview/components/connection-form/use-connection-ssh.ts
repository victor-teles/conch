import type { Dispatch, SetStateAction } from "react";

import { useCallback, useState } from "react";

import { pickSshIdentityFile } from "@/lib/ipc";

import type { FormState } from "./connection-form-state";

export const useConnectionSsh = (
  initial: FormState,
  setForm: Dispatch<SetStateAction<FormState>>,
  onEdit: () => void
) => {
  const [sshOpen, setSshOpen] = useState(Boolean(initial.sshHost));

  const handlePickIdentityFile = useCallback(async () => {
    const sshIdentityFile = await pickSshIdentityFile();
    if (sshIdentityFile) {
      setForm((prev) => ({ ...prev, sshIdentityFile }));
      onEdit();
    }
  }, [setForm, onEdit]);

  return { handlePickIdentityFile, setSshOpen, sshOpen };
};
