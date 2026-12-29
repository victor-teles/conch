import { describe, expect, it } from "vitest";

import { feedbackUrl, ISSUES_URL, systemName } from "./feedback.ts";

describe("feedbackUrl", () => {
  const url = new URL(
    feedbackUrl({
      arch: "arm64",
      channel: "beta",
      system: "macOS (Darwin 27.2.0)",
      version: "0.1.0-beta.1",
    })
  );

  it("opens a new issue on the Conch repository", () => {
    expect(`${url.origin}${url.pathname}`).toBe(ISSUES_URL);
  });

  it("fills in the build and the machine, and nothing else", () => {
    const body = url.searchParams.get("body");

    expect(body).toContain(
      "Conch 0.1.0-beta.1 (beta) · macOS (Darwin 27.2.0) · arm64"
    );
    expect([...url.searchParams.keys()]).toStrictEqual(["body"]);
  });
});

describe("systemName", () => {
  it.each([
    ["darwin", "27.2.0", "macOS (Darwin 27.2.0)"],
    ["win32", "10.0.26100", "Windows 11 (10.0.26100)"],
    ["win32", "10.0.19045", "Windows 10 (10.0.19045)"],
    ["linux", "6.8.0", "linux 6.8.0"],
  ] as const)("describes %s %s as %s", (platform, release, name) => {
    expect(systemName(platform, release)).toBe(name);
  });
});
