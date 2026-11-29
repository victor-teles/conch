import type { ClipboardEvent, Dispatch, SetStateAction } from "react";

import { useCallback } from "react";

import type { TlsMode } from "@/lib/ipc";

import { pickCaCertificate } from "@/lib/ipc";

import type { FormState } from "./connection-form-state";

import { parseConnectionUrl } from "./parse-connection-url";
import { withConnectionUrl, withHost, withSrv, withTlsMode } from "./tls-state";

export interface HostHandlers {
  handleHostChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  handleHostPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
}

export const useConnectionTls = (
  setForm: Dispatch<SetStateAction<FormState>>,
  onEdit: () => void
) => {
  const update = useCallback(
    (change: (prev: FormState) => FormState) => {
      setForm(change);
      onEdit();
    },
    [setForm, onEdit]
  );

  const handleHostChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const host = event.target.value;
      update((prev) => withHost(prev, host));
    },
    [update]
  );

  const handleHostPaste = useCallback(
    (event: ClipboardEvent<HTMLInputElement>) => {
      const parsed = parseConnectionUrl(event.clipboardData.getData("text"));
      if (!parsed) {
        return;
      }
      event.preventDefault();
      update((prev) => withConnectionUrl(prev, parsed));
    },
    [update]
  );

  const handleTlsModeChange = useCallback(
    (mode: TlsMode) => {
      update((prev) => ({ ...withTlsMode(prev, mode), tlsModeTouched: true }));
    },
    [update]
  );

  const handleSrvChange = useCallback(
    (srv: boolean) => {
      update((prev) => withSrv(prev, srv));
    },
    [update]
  );

  const handlePickCaCert = useCallback(async () => {
    const caCertPath = await pickCaCertificate();
    if (caCertPath) {
      update((prev) => ({ ...prev, caCertPath }));
    }
  }, [update]);

  const hostHandlers: HostHandlers = { handleHostChange, handleHostPaste };

  return {
    handlePickCaCert,
    handleSrvChange,
    handleTlsModeChange,
    hostHandlers,
  };
};
