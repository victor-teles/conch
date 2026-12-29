import { describe, expect, it } from "vitest";

import { isAbsoluteFilePath, windowsSystemFile } from "./windows-paths.ts";

describe("isAbsoluteFilePath", () => {
  it.each([
    "C:\\Users\\me\\.ssh\\id_ed25519",
    "c:/Users/me/key",
    "\\\\nas\\home\\key",
  ])("accepts %s on Windows", (filePath) => {
    expect(isAbsoluteFilePath(filePath, "win32")).toBeTruthy();
  });

  it.each([
    "",
    "id_rsa",
    "-i",
    "C:key",
    "\\keys\\id",
    "/keys/id",
    "\\\\.\\pipe\\agent",
    "\\\\?\\C:\\key",
  ])("refuses %j on Windows", (filePath) => {
    expect(isAbsoluteFilePath(filePath, "win32")).toBeFalsy();
  });

  it.each<[string, boolean]>([
    ["/Users/me/key", true],
    ["key", false],
    ["C:\\key", false],
  ])("reads %s as a POSIX path elsewhere", (filePath, expected) => {
    expect(isAbsoluteFilePath(filePath, "darwin")).toBe(expected);
    expect(isAbsoluteFilePath(filePath, "linux")).toBe(expected);
  });
});

describe("windowsSystemFile", () => {
  it("names a file in the Windows folder", () => {
    expect(windowsSystemFile("crypt32.dll", { SystemRoot: "D:\\WinNT" })).toBe(
      "D:\\WinNT\\System32\\crypt32.dll"
    );
  });

  it.each([undefined, "", "Windows", "\\Windows"])(
    "falls back to C:\\Windows for the SystemRoot %j",
    (SystemRoot) => {
      expect(windowsSystemFile("crypt32.dll", { SystemRoot })).toBe(
        "C:\\Windows\\System32\\crypt32.dll"
      );
    }
  );
});
