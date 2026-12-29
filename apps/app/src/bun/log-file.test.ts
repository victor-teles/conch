import { EventEmitter } from "node:events";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createLogFile,
  logDirFor,
  logLine,
  mirrorConsole,
  surviveUncaughtErrors,
} from "./log-file.ts";

const AT = new Date("2026-12-22T10:00:00Z");

describe("log file", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "conch-log-"));
  });

  afterEach(() => {
    rmSync(dir, { force: true, recursive: true });
  });

  it("appends timed lines", () => {
    const log = createLogFile({ dir: path.join(dir, "Logs"), now: () => AT });
    log.write("info", ["[link]", { route: "ask" }]);
    log.write("error", ["failed"]);

    expect(readFileSync(log.path, "utf8")).toBe(
      "2026-12-22T10:00:00.000Z info [link] { route: 'ask' }\n2026-12-22T10:00:00.000Z error failed\n"
    );
  });

  // Windows has no owner-only mode; %LOCALAPPDATA% is already private.
  it.skipIf(process.platform === "win32")(
    "creates a file only its owner can read",
    () => {
      const log = createLogFile({ dir: path.join(dir, "Logs"), now: () => AT });
      log.write("info", ["ready"]);
      expect(statSync(log.path).mode % 0o1000).toBe(0o600);
    }
  );

  it("keeps one earlier file when the log is full", () => {
    const log = createLogFile({ dir, maxBytes: 80, now: () => AT });
    for (const word of ["first", "second", "third"]) {
      log.write("log", [word]);
    }

    expect(readdirSync(dir).toSorted()).toStrictEqual([
      "conch.log",
      "conch.previous.log",
    ]);
    expect(readFileSync(log.path, "utf8")).toContain("third");
    expect(
      readFileSync(path.join(dir, "conch.previous.log"), "utf8")
    ).toContain("second");
  });

  it("stays quiet when it cannot write", () => {
    const blocked = path.join(dir, "file");
    writeFileSync(blocked, "");
    const log = createLogFile({ dir: path.join(blocked, "Logs") });
    expect(() => log.write("error", ["lost"])).not.toThrow();
  });

  it("hides the password of a connection URL and keeps an error's stack", () => {
    const line = logLine(AT, "error", [
      new Error("cannot reach postgres://ana:s3cret@db.example.com/shop"),
    ]);
    expect(line).toContain("postgres://ana:•••@db.example.com/shop");
    expect(line).not.toContain("s3cret");
    expect(line).toContain("log-file.test.ts");
  });

  it("prints to the console as before and copies the line to the file", () => {
    const warn = vi.fn();
    const silent = vi.fn();
    const target = {
      debug: silent,
      error: silent,
      info: silent,
      log: silent,
      warn,
    };
    const log = { path: "", write: vi.fn() };
    mirrorConsole(target, log);
    target.warn("low", 1);

    expect(warn).toHaveBeenCalledWith("low", 1);
    expect(log.write).toHaveBeenCalledWith("warn", ["low", 1]);
  });

  it("logs an uncaught error and drops the listener that would quit the app", () => {
    const print = vi.spyOn(console, "error").mockReturnValue();
    const quit = vi.fn();
    // oxlint-disable-next-line unicorn/prefer-event-target -- stands in for process
    const source = new EventEmitter();
    source.on("uncaughtException", quit);
    surviveUncaughtErrors(source);
    const error = new Error("boom");
    source.emit("uncaughtException", error);
    source.emit("unhandledRejection", error);

    expect(quit).not.toHaveBeenCalled();
    expect(print.mock.calls).toStrictEqual([
      ["[crash] uncaught error", error],
      ["[crash] unhandled rejection", error],
    ]);
    print.mockRestore();
  });
});

describe("logDirFor", () => {
  it("uses the Logs folder of the Mac", () => {
    expect(logDirFor("darwin", "/Users/ana")).toBe(
      "/Users/ana/Library/Logs/Conch"
    );
  });

  it("uses the local app data folder on Windows", () => {
    expect(
      logDirFor("win32", String.raw`C:\Users\ana`, String.raw`D:\Local`)
    ).toBe(String.raw`D:\Local\Conch\Logs`);
    expect(logDirFor("win32", String.raw`C:\Users\ana`)).toBe(
      String.raw`C:\Users\ana\AppData\Local\Conch\Logs`
    );
  });
});
