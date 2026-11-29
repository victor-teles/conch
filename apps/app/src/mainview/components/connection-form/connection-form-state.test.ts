import { describe, expect, it } from "vitest";

import type { DatabaseConnection } from "@/lib/connections";

import {
  connectionToFormState,
  INITIAL_STATE,
  isDirtyForm,
} from "./connection-form-state";

describe("isDirtyForm", () => {
  it("treats the untouched form as clean", () => {
    expect(isDirtyForm({ ...INITIAL_STATE })).toBeFalsy();
  });

  it("treats any changed field as dirty", () => {
    expect(isDirtyForm({ ...INITIAL_STATE, host: "db.internal" })).toBeTruthy();
    expect(isDirtyForm({ ...INITIAL_STATE, type: "mysql" })).toBeTruthy();
    expect(isDirtyForm({ ...INITIAL_STATE, piiRedaction: true })).toBeTruthy();
  });
});

describe("connectionToFormState", () => {
  const saved: DatabaseConnection = {
    createdAt: "2026-01-01T00:00:00.000Z",
    database: "app",
    host: "db.example.com",
    id: "c1",
    lastConnectedAt: null,
    name: "App",
    password: "",
    pinned: false,
    port: 5432,
    type: "postgresql",
    username: "app",
  };

  it("reads a connection saved before TLS existed as off", () => {
    expect(connectionToFormState(saved)).toMatchObject({
      caCertPath: "",
      srv: false,
      tlsMode: "off",
      tlsModeTouched: true,
    });
  });

  it("reads the saved TLS mode, CA and SRV", () => {
    expect(
      connectionToFormState({
        ...saved,
        srv: true,
        tls: { caCertPath: "/ca.pem", mode: "verify" },
        type: "mongodb",
      })
    ).toMatchObject({ caCertPath: "/ca.pem", srv: true, tlsMode: "verify" });
  });

  it("reads the saved SSH tunnel, and none as empty fields", () => {
    expect(connectionToFormState(saved)).toMatchObject({
      sshHost: "",
      sshIdentityFile: "",
      sshPort: "",
      sshUser: "",
    });
    expect(
      connectionToFormState({
        ...saved,
        ssh: { host: "bastion", identityFile: "/k", port: 2222, user: "me" },
      })
    ).toMatchObject({
      sshHost: "bastion",
      sshIdentityFile: "/k",
      sshPort: "2222",
      sshUser: "me",
    });
  });

  it("reads the saved notes and value hints choice", () => {
    expect(connectionToFormState(saved)).toMatchObject({
      aiNotes: "",
      valueHints: undefined,
    });
    expect(
      connectionToFormState({ ...saved, aiNotes: "a = b", valueHints: false })
    ).toMatchObject({ aiNotes: "a = b", valueHints: false });
  });
});
