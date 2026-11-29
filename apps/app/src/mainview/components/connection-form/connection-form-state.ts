import type {
  ConnectionColor,
  ConnectionEnvironment,
  DatabaseConnection,
  DatabaseType,
} from "@/lib/connections";
import type { TlsMode } from "@/lib/ipc";

import { DEFAULT_PORTS } from "@/lib/connections";

export interface FormState {
  name: string;
  type: DatabaseType;
  host: string;
  port: string;
  database: string;
  username: string;
  password: string;
  authSource: string;
  trustServerCertificate: boolean;
  tlsMode: TlsMode;
  tlsModeTouched: boolean;
  caCertPath: string;
  srv: boolean;
  sshHost: string;
  sshPort: string;
  sshUser: string;
  sshIdentityFile: string;
  emoji: string;
  color: ConnectionColor | "";
  environment: ConnectionEnvironment | "";
  piiRedaction: boolean | undefined;
  customPiiPatterns: string;
  aiNotes: string;
  valueHints: boolean | undefined;
}

export type TestStatus =
  | { state: "idle" }
  | { state: "testing" }
  | { state: "success"; message: string; latencyMs: number }
  | { state: "error"; message: string };

export const INITIAL_STATE: FormState = {
  aiNotes: "",
  authSource: "",
  caCertPath: "",
  color: "",
  customPiiPatterns: "",
  database: "",
  emoji: "",
  environment: "",
  host: "localhost",
  name: "",
  password: "",
  piiRedaction: undefined,
  port: String(DEFAULT_PORTS.postgresql),
  srv: false,
  sshHost: "",
  sshIdentityFile: "",
  sshPort: "",
  sshUser: "",
  tlsMode: "off",
  tlsModeTouched: false,
  trustServerCertificate: true,
  type: "postgresql",
  username: "",
  valueHints: undefined,
};

type SshFields = Pick<
  FormState,
  "sshHost" | "sshIdentityFile" | "sshPort" | "sshUser"
>;

const sshFields = (ssh: DatabaseConnection["ssh"]): SshFields => ({
  sshHost: ssh?.host ?? "",
  sshIdentityFile: ssh?.identityFile ?? "",
  sshPort: ssh?.port ? String(ssh.port) : "",
  sshUser: ssh?.user ?? "",
});

export const connectionToFormState = (conn: DatabaseConnection): FormState => ({
  aiNotes: conn.aiNotes ?? "",
  authSource: conn.authSource ?? "",
  caCertPath: conn.tls?.caCertPath ?? "",
  color: conn.color ?? "",
  customPiiPatterns: conn.customPiiPatterns?.join("\n") ?? "",
  database: conn.database,
  emoji: conn.emoji ?? "",
  environment: conn.environment ?? "",
  host: conn.host,
  name: conn.name,
  password: conn.password,
  piiRedaction: conn.piiRedaction,
  port: String(conn.port),
  srv: conn.srv ?? false,
  ...sshFields(conn.ssh),
  tlsMode: conn.tls?.mode ?? "off",
  tlsModeTouched: true,
  trustServerCertificate: conn.trustServerCertificate ?? true,
  type: conn.type,
  username: conn.username,
  valueHints: conn.valueHints,
});

const FORM_FIELDS = Object.keys(INITIAL_STATE) as (keyof FormState)[];

export const isDirtyForm = (form: FormState): boolean =>
  FORM_FIELDS.some((field) => form[field] !== INITIAL_STATE[field]);

// A New Connection form the user left before saving; it lives in renderer
// memory only, never in storage, because it can hold a password.
export interface ConnectionDraft {
  initial: FormState | null;
  onLeave: (form: FormState) => void;
}
