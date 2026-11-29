import { describe, expect, it } from "vitest";

import type { FormState } from "./connection-form-state";

import { INITIAL_STATE } from "./connection-form-state";
import { offersSsh, sshOptionsOf, sshProblem } from "./ssh-state";

const form = (overrides: Partial<FormState> = {}): FormState => ({
  ...INITIAL_STATE,
  ...overrides,
});

describe("ssh state", () => {
  it("offers a tunnel for server databases only", () => {
    expect(offersSsh(form())).toBeTruthy();
    expect(offersSsh(form({ type: "redis" }))).toBeTruthy();
    expect(offersSsh(form({ type: "sqlite" }))).toBeFalsy();
    expect(offersSsh(form({ type: "duckdb" }))).toBeFalsy();
    expect(offersSsh(form({ srv: true, type: "mongodb" }))).toBeFalsy();
  });

  it("builds no tunnel without an SSH host", () => {
    expect(sshOptionsOf(form({ sshUser: "me" }))).toBeUndefined();
    expect(
      sshOptionsOf(form({ sshHost: "bastion", type: "sqlite" }))
    ).toBeUndefined();
  });

  it("trims values and sends missing ones as null", () => {
    expect(
      sshOptionsOf(
        form({
          sshHost: " bastion ",
          sshIdentityFile: " ",
          sshPort: "2222",
          sshUser: "",
        })
      )
    ).toStrictEqual({
      host: "bastion",
      identityFile: null,
      port: 2222,
      user: null,
    });
  });

  it("checks the SSH port only when a tunnel is set", () => {
    expect(sshProblem(form({ sshPort: "0" }))).toBeNull();
    expect(sshProblem(form({ sshHost: "bastion", sshPort: "22" }))).toBeNull();
    expect(sshProblem(form({ sshHost: "bastion", sshPort: "" }))).toBeNull();
    for (const sshPort of ["0", "70000", "2.5", "abc"]) {
      expect(sshProblem(form({ sshHost: "bastion", sshPort }))).toBe(
        "SSH port must be between 1 and 65535"
      );
    }
  });
});
