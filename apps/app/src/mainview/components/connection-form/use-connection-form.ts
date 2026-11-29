import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import type {
  ConnectionColor,
  ConnectionEnvironment,
  DatabaseConnection,
  DatabaseType,
} from "@/lib/connections";

import { saveConnection, updateConnection } from "@/lib/connections";

import type {
  ConnectionDraft,
  FormState,
  TestStatus,
} from "./connection-form-state";

import { INITIAL_STATE, connectionToFormState } from "./connection-form-state";
import { NEEDS_HOST, NEEDS_USERNAME } from "./constants";
import { withDatabaseType } from "./database-type-state";
import { attemptTestConnection, buildConnection, validate } from "./lib";
import { useConnectionAiContext } from "./use-connection-ai-context";
import { useConnectionSsh } from "./use-connection-ssh";
import { useConnectionTls } from "./use-connection-tls";

export const useConnectionForm = (
  connection: DatabaseConnection | undefined,
  onSuccess?: (connection: DatabaseConnection) => void,
  draft?: ConnectionDraft
) => {
  const [initial] = useState<FormState>(() =>
    connection
      ? connectionToFormState(connection)
      : (draft?.initial ?? INITIAL_STATE)
  );
  const [form, setForm] = useState<FormState>(initial);
  const [testStatus, setTestStatus] = useState<TestStatus>({ state: "idle" });
  const [formError, setFormError] = useState<string | null>(null);
  const [appearanceOpen, setAppearanceOpen] = useState(
    Boolean(initial.emoji || initial.color)
  );

  const latestForm = useRef(form);
  const savedForm = useRef(false);
  useEffect(() => {
    latestForm.current = form;
  }, [form]);
  const leave = useEffectEvent(() => {
    if (!savedForm.current) {
      draft?.onLeave(latestForm.current);
    }
  });
  useEffect(() => () => leave(), []);

  const hasHost = NEEDS_HOST.has(form.type);
  const hasUsername = NEEDS_USERNAME.has(form.type);

  const markEdited = useCallback(() => {
    setTestStatus({ state: "idle" });
    setFormError(null);
  }, []);
  const tls = useConnectionTls(setForm, markEdited);
  const ssh = useConnectionSsh(initial, setForm, markEdited);
  const aiContext = useConnectionAiContext(initial, setForm);

  const updateField = useCallback(
    <K extends keyof FormState>(key: K) =>
      (e: React.ChangeEvent<HTMLInputElement>) => {
        setForm((prev) => ({ ...prev, [key]: e.target.value }));
        setTestStatus({ state: "idle" });
        setFormError(null);
      },
    []
  );

  const handleTypeChange = useCallback((value: DatabaseType | null) => {
    if (!value) {
      return;
    }
    setForm((prev) => withDatabaseType(prev, value));
    setTestStatus({ state: "idle" });
  }, []);

  const handleColorSelect = useCallback((color: ConnectionColor | "") => {
    setForm((prev) => ({ ...prev, color }));
  }, []);

  const handleTrustCertChange = useCallback((checked: boolean) => {
    setForm((prev) => ({ ...prev, trustServerCertificate: checked }));
    setTestStatus({ state: "idle" });
  }, []);

  const handleEmojiSelect = useCallback((emoji: string) => {
    setForm((prev) => ({ ...prev, emoji }));
  }, []);

  const handleEnvChange = useCallback((value: string | null) => {
    if (!value) {
      return;
    }
    const env = value === "none" ? "" : (value as ConnectionEnvironment);
    setForm((prev) => ({
      ...prev,
      environment: env,
      piiRedaction:
        env === "prod" && prev.piiRedaction === undefined
          ? true
          : prev.piiRedaction,
      valueHints: env === "prod" ? undefined : prev.valueHints,
    }));
  }, []);

  const handleTestConnection = useCallback(async () => {
    const validationError = validate(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    setTestStatus({ state: "testing" });
    const status = await attemptTestConnection(form);
    setTestStatus(status);
  }, [form]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const error = validate(form);
      if (error) {
        setFormError(error);
        return;
      }
      setFormError(null);

      if (connection) {
        const updated: DatabaseConnection = {
          ...buildConnection(form),
          createdAt: connection.createdAt,
          id: connection.id,
          lastConnectedAt: connection.lastConnectedAt,
          pinned: connection.pinned,
          runConfig: connection.runConfig,
        };
        await updateConnection(updated);
        savedForm.current = true;
        onSuccess?.(updated);
      } else {
        const newConn = buildConnection(form);
        await saveConnection(newConn);
        savedForm.current = true;
        onSuccess?.(newConn);
      }
    },
    [form, connection, onSuccess]
  );

  return {
    ...tls,
    ...ssh,
    ...aiContext,
    appearanceOpen,
    form,
    formError,
    handleColorSelect,
    handleEmojiSelect,
    handleEnvChange,
    handleSubmit,
    handleTestConnection,
    handleTrustCertChange,
    handleTypeChange,
    hasHost,
    hasUsername,
    setAppearanceOpen,
    testStatus,
    updateField,
  };
};
