import { readFile } from "node:fs/promises";

const UNRELEASED = "unreleased";
const BETA = /^\d+\.\d+\.\d+-beta\.\d+$/u;

const headingName = (line: string): string | null => {
  const match = /^##\s+(.+?)\s*$/u.exec(line);
  return match?.[1] ?? null;
};

// Accepts `## 0.1.0`, `## v0.1.0`, `## [0.1.0]` and a trailing date.
const namesVersion = (heading: string, version: string): boolean => {
  const name = heading.replace(/^\[?v?/u, "").split(/[\]\s]/u)[0];
  return name === version;
};

const sectionBody = (
  lines: readonly string[],
  matches: (heading: string) => boolean
): string | null => {
  const start = lines.findIndex((line) => {
    const heading = headingName(line);
    return heading !== null && matches(heading);
  });
  if (start === -1) {
    return null;
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => headingName(line) !== null);
  const body = (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
  return body === "" ? null : body;
};

export const releaseNotes = (changelog: string, version: string): string => {
  const lines = changelog.split(/\r?\n/u);
  const own = sectionBody(lines, (heading) => namesVersion(heading, version));
  if (own) {
    return `${own}\n`;
  }
  if (BETA.test(version)) {
    const unreleased = sectionBody(
      lines,
      (heading) => heading.toLowerCase() === UNRELEASED
    );
    if (unreleased) {
      return `${unreleased}\n`;
    }
    throw new Error(
      `CHANGELOG.md has no "## ${version}" or "## Unreleased" section with notes.`
    );
  }
  throw new Error(`CHANGELOG.md has no "## ${version}" section with notes.`);
};

if (import.meta.main) {
  const [version, changelogPath = "CHANGELOG.md"] = process.argv.slice(2);
  if (!version) {
    console.error(
      "Usage: bun scripts/release-notes.ts <version> [CHANGELOG.md]"
    );
    process.exit(2);
  }
  const changelog = await readFile(changelogPath, "utf8");
  process.stdout.write(releaseNotes(changelog, version));
}
