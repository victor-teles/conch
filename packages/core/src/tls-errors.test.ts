import { describe, expect, it } from "vitest";

import {
  TLS_CERTIFICATE_MESSAGE,
  TLS_REQUIRED_MESSAGE,
  tlsFailure,
} from "./tls-errors.ts";

const withCode = (code: string, message = "") =>
  Object.assign(new Error(message), { code });

describe("tlsFailure", () => {
  it("recognises certificate failures by code", () => {
    expect(tlsFailure(withCode("DEPTH_ZERO_SELF_SIGNED_CERT"))).toMatchObject({
      code: "TLS_CERTIFICATE",
      message: TLS_CERTIFICATE_MESSAGE,
    });
    expect(tlsFailure(withCode("ERR_TLS_CERT_ALTNAME_INVALID"))?.code).toBe(
      "TLS_CERTIFICATE"
    );
  });

  it("recognises certificate failures by message", () => {
    expect(tlsFailure(new Error("self-signed certificate"))?.code).toBe(
      "TLS_CERTIFICATE"
    );
    expect(
      tlsFailure(new Error("unable to get local issuer certificate"))?.code
    ).toBe("TLS_CERTIFICATE");
  });

  it("looks inside causes, aggregate errors and Mongo server descriptions", () => {
    const wrapped = new Error("connect failed", {
      cause: withCode("SELF_SIGNED_CERT_IN_CHAIN"),
    });
    expect(tlsFailure(wrapped)?.code).toBe("TLS_CERTIFICATE");

    const aggregate = new AggregateError(
      [new Error("ECONNREFUSED"), withCode("CERT_HAS_EXPIRED")],
      "connect failed"
    );
    expect(tlsFailure(aggregate)?.code).toBe("TLS_CERTIFICATE");

    const selection = Object.assign(new Error("Server selection timed out"), {
      reason: {
        servers: new Map([
          ["db:27017", { error: withCode("UNABLE_TO_VERIFY_LEAF_SIGNATURE") }],
        ]),
      },
    });
    expect(tlsFailure(selection)?.code).toBe("TLS_CERTIFICATE");
  });

  it("recognises servers that refuse plaintext", () => {
    const cases = [
      withCode("28000", 'no pg_hba.conf entry for host "1.2.3.4", SSL off'),
      new Error("connection is insecure (try using `sslmode=require`)"),
      withCode(
        "ER_SECURE_TRANSPORT_REQUIRED",
        "Connections using insecure transport are prohibited"
      ),
      new Error("SSL connection is required. Please specify SSL options."),
    ];
    for (const error of cases) {
      expect(tlsFailure(error)).toMatchObject({
        code: "TLS_REQUIRED",
        message: TLS_REQUIRED_MESSAGE,
      });
    }
  });

  it("leaves other errors alone", () => {
    expect(tlsFailure(withCode("ECONNREFUSED", "connect refused"))).toBeNull();
    expect(tlsFailure(new Error("password authentication failed"))).toBeNull();
    expect(tlsFailure("boom")).toBeNull();
    expect(tlsFailure(null)).toBeNull();
  });

  it("stops on cyclic causes", () => {
    const loop: { message: string; cause?: unknown } = { message: "loop" };
    loop.cause = loop;
    expect(tlsFailure(loop)).toBeNull();
  });
});
