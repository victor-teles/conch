import { describe, expect, it } from "vitest";

import { parseEvalOptions } from "./options.ts";

describe("parseEvalOptions", () => {
  it("reads a self-test over every database", () => {
    expect(parseEvalOptions(["--self-test"])).toStrictEqual({
      ok: true,
      options: {
        context: { coldValues: false, notes: false, schemaContext: true },
        databases: ["store", "messy"],
        kind: "self-test",
        only: null,
        outDir: null,
        verbose: false,
      },
    });
  });

  it("defaults the model to the provider's default", () => {
    expect(
      parseEvalOptions(["--provider", "anthropic", "--db", "messy"])
    ).toStrictEqual({
      ok: true,
      options: {
        baseUrl: null,
        context: { coldValues: false, notes: false, schemaContext: true },
        databases: ["messy"],
        kind: "model",
        model: "claude-opus-5-5",
        only: null,
        outDir: null,
        provider: "anthropic",
        verbose: false,
      },
    });
  });

  it("passes the model, base URL, case and output directory through", () => {
    expect(
      parseEvalOptions([
        "--provider",
        "local",
        "--model",
        "qwen2.5-coder",
        "--base-url",
        "http://localhost:11434/v1",
        "--only",
        "store-003",
        "--out",
        "/tmp/evals",
      ])
    ).toMatchObject({
      ok: true,
      options: {
        baseUrl: "http://localhost:11434/v1",
        model: "qwen2.5-coder",
        only: "store-003",
        outDir: "/tmp/evals",
        provider: "local",
      },
    });
  });

  it.each([
    [[], "Pass --self-test or --provider"],
    [["--provider", "acme"], "Pass --self-test or --provider"],
    [["--provider", "openrouter"], "--model is required for openrouter."],
    [["--self-test", "--db", "pg"], 'Unknown --db "pg".'],
    [["--self-test", "--chatty"], "Unknown option"],
  ])("rejects %j", (argv, message) => {
    expect(parseEvalOptions(argv)).toMatchObject({
      message: expect.stringContaining(message),
      ok: false,
    });
  });

  it("reads the context switches", () => {
    expect(
      parseEvalOptions([
        "--self-test",
        "--notes",
        "--no-context",
        "--cold-values",
        "--verbose",
      ])
    ).toMatchObject({
      ok: true,
      options: {
        context: { coldValues: true, notes: true, schemaContext: false },
        verbose: true,
      },
    });
  });
});
