import type { DatabaseType } from "@/lib/connections";

import { DEFAULT_PORTS } from "@/lib/connections";

import type { FormState } from "./connection-form-state";

import { NEEDS_HOST, NEEDS_USERNAME } from "./constants";
import { withTlsMode } from "./tls-state";

export const withDatabaseType = (
  prev: FormState,
  type: DatabaseType
): FormState =>
  withTlsMode(
    {
      ...prev,
      database: type === "redis" ? "0" : prev.database,
      host: NEEDS_HOST.has(type) ? prev.host || "localhost" : "",
      password: NEEDS_HOST.has(type) ? prev.password : "",
      port: String(DEFAULT_PORTS[type]),
      type,
      username: NEEDS_USERNAME.has(type) ? prev.username : "",
    },
    prev.tlsMode
  );
