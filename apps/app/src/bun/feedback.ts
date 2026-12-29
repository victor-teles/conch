export const ISSUES_URL = "https://github.com/victor-teles/conch/issues/new";

export interface BuildInfo {
  version: string;
  channel: string;
  system: string;
  arch: string;
}

const WINDOWS_11_BUILD = 22_000;

export const systemName = (
  platform: NodeJS.Platform,
  release: string
): string => {
  if (platform === "darwin") {
    return `macOS (Darwin ${release})`;
  }
  if (platform !== "win32") {
    return `${platform} ${release}`;
  }
  // Windows 11 still reports itself as 10.0; only the build tells them apart.
  const build = Number(release.split(".")[2] ?? 0);
  return `Windows ${build >= WINDOWS_11_BUILD ? "11" : "10"} (${release})`;
};

// Only the build and the machine are filled in: never a query, a row or a
// connection, so the issue is safe to post in public as it opens.
export const feedbackUrl = ({
  version,
  channel,
  system,
  arch,
}: BuildInfo): string => {
  const body = [
    "**What happened?**",
    "",
    "",
    "**What did you expect?**",
    "",
    "",
    "<!-- If something crashed, run Reveal Log in Conch and attach conch.log. Read it first: an error message can quote part of a query or a value. -->",
    "",
    "---",
    `Conch ${version} (${channel}) · ${system} · ${arch}`,
  ].join("\n");
  return `${ISSUES_URL}?${new URLSearchParams({ body })}`;
};
