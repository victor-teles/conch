import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { releaseNotes } from "./release-notes.ts";

const CHANGELOG = `# Changelog

What changed in each release of Conch, newest first.

## Unreleased

The launcher.

### New

- Ask a question.

## [0.2.0] - 2026-12-01

- Boards refresh faster.

## v0.1.0

- First launcher release.
`;

describe("releaseNotes", () => {
  it("picks the section named after the version", () => {
    expect(releaseNotes(CHANGELOG, "0.2.0")).toBe("- Boards refresh faster.\n");
    expect(releaseNotes(CHANGELOG, "0.1.0")).toBe(
      "- First launcher release.\n"
    );
  });

  it("keeps a section's subheadings and stops at the next release", () => {
    const notes = releaseNotes(CHANGELOG, "0.3.0-beta.1");

    expect(notes).toBe("The launcher.\n\n### New\n\n- Ask a question.\n");
  });

  it("prefers a beta's own section over Unreleased", () => {
    const changelog = `${CHANGELOG}\n## 0.3.0-beta.2\n\n- A fix.\n`;

    expect(releaseNotes(changelog, "0.3.0-beta.2")).toBe("- A fix.\n");
  });

  it("does not take one version's notes for another", () => {
    expect(() => releaseNotes(CHANGELOG, "0.1.1")).toThrow(
      'CHANGELOG.md has no "## 0.1.1" section with notes.'
    );
    expect(() => releaseNotes(CHANGELOG, "0.2")).toThrow(/no "## 0.2"/u);
  });

  it("fails loudly for a beta when neither section exists", () => {
    expect(() =>
      releaseNotes("# Changelog\n\n## 0.1.0\n\n- Old.\n", "0.2.0-beta.1")
    ).toThrow(
      'CHANGELOG.md has no "## 0.2.0-beta.1" or "## Unreleased" section with notes.'
    );
  });

  it("treats an empty section as missing", () => {
    expect(() =>
      releaseNotes("## Unreleased\n\n## 0.1.0\n\n- Old.\n", "0.2.0-beta.1")
    ).toThrow(/Unreleased/u);
  });

  it("reads the repo's changelog for this beta", async () => {
    const changelog = await readFile(
      path.resolve(import.meta.dirname, "../../../CHANGELOG.md"),
      "utf8"
    );

    expect(releaseNotes(changelog, "0.1.0-beta.1")).toContain(
      "The first release of Conch as a database launcher."
    );
  });
});
