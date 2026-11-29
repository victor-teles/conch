import { DbError } from "./error.ts";

export const TLS_CERTIFICATE_MESSAGE =
  "The server's certificate could not be verified. Use Require, or add the server's CA certificate.";
export const TLS_REQUIRED_MESSAGE =
  "This server requires TLS. Set TLS to Require.";

const CERTIFICATE_CODES = new Set([
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "CERT_SIGNATURE_FAILURE",
  "CERT_UNTRUSTED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

const CERTIFICATE_PATTERN =
  /self[- ]signed certificate|unable to verify the first certificate|unable to get (local )?issuer certificate|certificate has expired|does not match certificate|certificate verify failed/i;

const TLS_REQUIRED_CODES = new Set(["ER_SECURE_TRANSPORT_REQUIRED"]);

const TLS_REQUIRED_PATTERN =
  /insecure transport|insecure connection|connection is insecure|SSL connection is required|SSL off\b|no encryption|must use SSL|requires? (SSL|TLS)|sslmode=require/i;

const MAX_DEPTH = 4;

interface ErrorLike {
  code?: unknown;
  message?: unknown;
  cause?: unknown;
  errors?: unknown;
  reason?: { servers?: unknown };
}

const nestedErrors = (err: ErrorLike): unknown[] => {
  const nested: unknown[] = [];
  if (err.cause !== undefined) {
    nested.push(err.cause);
  }
  if (Array.isArray(err.errors)) {
    nested.push(...err.errors);
  }
  const servers = err.reason?.servers;
  if (servers instanceof Map) {
    for (const server of servers.values()) {
      nested.push((server as { error?: unknown }).error);
    }
  }
  return nested.filter((item) => item !== null && item !== undefined);
};

type TlsProblem = "certificate" | "required";

const classify = (err: unknown, depth: number): TlsProblem | null => {
  if (typeof err !== "object" || err === null || depth > MAX_DEPTH) {
    return null;
  }
  const e = err as ErrorLike;
  const code = typeof e.code === "string" ? e.code : "";
  const message = typeof e.message === "string" ? e.message : "";
  if (CERTIFICATE_CODES.has(code) || CERTIFICATE_PATTERN.test(message)) {
    return "certificate";
  }
  if (TLS_REQUIRED_CODES.has(code) || TLS_REQUIRED_PATTERN.test(message)) {
    return "required";
  }
  for (const inner of nestedErrors(e)) {
    const problem = classify(inner, depth + 1);
    if (problem) {
      return problem;
    }
  }
  return null;
};

export const tlsFailure = (err: unknown): DbError | null => {
  const problem = classify(err, 0);
  if (problem === "certificate") {
    return new DbError("TLS_CERTIFICATE", TLS_CERTIFICATE_MESSAGE);
  }
  if (problem === "required") {
    return new DbError("TLS_REQUIRED", TLS_REQUIRED_MESSAGE);
  }
  return null;
};
